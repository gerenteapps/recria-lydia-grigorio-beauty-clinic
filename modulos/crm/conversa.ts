"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { exigirUsuario } from "@/lib/auth/sessao";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { criarClienteServidor } from "@/lib/supabase/server";
import { enviarAoLead } from "@/lib/whatsapp/enviar";
import { normalizarRespostas } from "@/lib/crm/card";
import { atualizarContatoDoLead, fotoVelha } from "@/lib/whatsapp/contato";
import { BUCKET_DO_WHATSAPP, extensaoDoMime, urlAssinada } from "@/lib/whatsapp/midia";
import { atualizarEstadoDoCanal } from "@/lib/whatsapp/saude";
import { clienteDoWhatsapp } from "@/lib/whatsapp/servidor";
import type { ClienteUazapi, ResultadoDoWebhook, SituacaoDoNumero, TipoDeMidia } from "@/lib/whatsapp/uazapi";
import { urlDoSite } from "@/lib/seguranca/site";
import { pode } from "@/modulos/registro";

// Server Actions da conversa do WhatsApp (0010). A pessoa grava a própria mensagem pela RLS
// (autor usuario, status enviando); o envio pela UAZAPI e o status são do servidor (cliente admin).
// Conectar, desconectar, lembretes e IA: só quem tem crm.whatsapp.configurar (o admin, ou concessão).

export type ResultadoDaConversa = { ok: true; id?: string } | { ok: false; erro: string };

const UUID = z.string().uuid();
const SEM_WHATSAPP = "O WhatsApp do sistema não está configurado. Veja em Configurações › WhatsApp.";
const LIMITE_DO_ANEXO = 16 * 1024 * 1024;
const MIMES: Record<string, TipoDeMidia> = {
  "image/jpeg": "image",
  "image/png": "image",
  "image/webp": "image",
  "video/mp4": "video",
  "application/pdf": "document",
  "audio/mpeg": "audio",
  "audio/ogg": "audio",
  "audio/mp4": "audio",
  // o gravador do card (MediaRecorder): webm/opus no Chrome, ogg/opus no Firefox, mp4 no Safari
  "audio/webm": "audio",
};

/** O mime sem os parâmetros ("audio/webm;codecs=opus" → "audio/webm"). */
function mimeBase(mime: string): string {
  return mime.split(";")[0]!.trim().toLowerCase();
}

function atualizar(leadId?: string) {
  revalidatePath("/crm/conversas");
  if (leadId) revalidatePath(`/crm/leads/${leadId}`);
}

async function leadVisivel(leadId: string): Promise<{ id: string; empresa_id: string } | null> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("lead").select("id, empresa_id").eq("id", leadId).maybeSingle();
  return (data as { id: string; empresa_id: string } | null) ?? null;
}

export async function enviarMensagemNoWhatsapp(leadId: string, texto: string): Promise<ResultadoDaConversa> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, "crm.lead.escrever")) return { ok: false, erro: "Você não tem permissão para isso." };
  if (!UUID.safeParse(leadId).success) return { ok: false, erro: "Lead inválido." };
  const limpo = texto.trim();
  if (!limpo) return { ok: false, erro: "Escreva a mensagem." };
  if (limpo.length > 4000) return { ok: false, erro: "Mensagem longa demais (até 4.000 letras)." };
  const whatsapp = clienteDoWhatsapp();
  if (!whatsapp) return { ok: false, erro: SEM_WHATSAPP };
  const lead = await leadVisivel(leadId);
  if (!lead) return { ok: false, erro: "Lead não encontrado." };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("mensagem")
    .insert({ empresa_id: lead.empresa_id, lead_id: lead.id, direcao: "saida", autor: "usuario", autor_id: usuario.id, tipo: "texto", texto: limpo, status: "enviando" })
    .select("id")
    .single();
  if (error || !data) return { ok: false, erro: "Não deu para gravar a mensagem." };
  const r = await enviarAoLead(criarClienteAdmin(), whatsapp, { leadId, texto: limpo, autor: "usuario", autorId: usuario.id, mensagemId: (data as { id: string }).id });
  atualizar(leadId);
  return r.ok ? { ok: true, id: r.mensagemId } : { ok: false, erro: `Não saiu: ${r.erro}` };
}

/** O caminho e o token para o navegador subir o arquivo direto no Storage (a Vercel corta > 4,5 MB). */
export async function prepararAnexoNoWhatsapp(leadId: string, mime: string, tamanho: number): Promise<{ ok: true; caminho: string; token: string } | { ok: false; erro: string }> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, "crm.lead.escrever")) return { ok: false, erro: "Você não tem permissão para isso." };
  if (!UUID.safeParse(leadId).success || !(await leadVisivel(leadId))) return { ok: false, erro: "Lead não encontrado." };
  if (!MIMES[mimeBase(mime)]) return { ok: false, erro: "Tipo de arquivo não aceito (imagem, vídeo MP4, PDF ou áudio)." };
  if (!Number.isFinite(tamanho) || tamanho <= 0 || tamanho > LIMITE_DO_ANEXO) return { ok: false, erro: "Arquivo de até 16 MB." };
  const caminho = `${leadId}/saida-${randomUUID()}.${extensaoDoMime(mimeBase(mime))}`;
  const { data, error } = await criarClienteAdmin().storage.from(BUCKET_DO_WHATSAPP).createSignedUploadUrl(caminho);
  if (error || !data) return { ok: false, erro: "Não deu para preparar o envio do arquivo." };
  return { ok: true, caminho, token: data.token };
}

export async function enviarAnexoNoWhatsapp(leadId: string, caminho: string, nome: string, mimeOriginal: string, legenda: string, comoVoz = false): Promise<ResultadoDaConversa> {
  const mime = mimeBase(mimeOriginal);
  const usuario = await exigirUsuario();
  if (!pode(usuario, "crm.lead.escrever")) return { ok: false, erro: "Você não tem permissão para isso." };
  if (!UUID.safeParse(leadId).success || !caminho.startsWith(`${leadId}/saida-`) || caminho.includes("..")) return { ok: false, erro: "Arquivo inválido." };
  const doArquivo = MIMES[mime];
  if (!doArquivo) return { ok: false, erro: "Tipo de arquivo não aceito." };
  // o áudio gravado no card vai como mensagem de voz (ptt), como no Venttur
  const tipo: TipoDeMidia = comoVoz && doArquivo === "audio" ? "ptt" : doArquivo;
  const whatsapp = clienteDoWhatsapp();
  if (!whatsapp) return { ok: false, erro: SEM_WHATSAPP };
  const lead = await leadVisivel(leadId);
  if (!lead) return { ok: false, erro: "Lead não encontrado." };
  const nomeLimpo = nome.replace(/[\r\n]/g, " ").trim().slice(0, 200) || null;
  const texto = legenda.trim().slice(0, 1000) || null;
  const supabase = await criarClienteServidor();
  const tipoDaMensagem = { image: "imagem", video: "video", document: "documento", audio: "audio", ptt: "audio" }[tipo];
  const { data, error } = await supabase
    .from("mensagem")
    .insert({ empresa_id: lead.empresa_id, lead_id: lead.id, direcao: "saida", autor: "usuario", autor_id: usuario.id, tipo: tipoDaMensagem, texto, midia_caminho: caminho, midia_mime: mime, midia_nome: nomeLimpo, midia_status: "pronta", status: "enviando" })
    .select("id")
    .single();
  if (error || !data) return { ok: false, erro: "Não deu para gravar a mensagem." };
  const r = await enviarAoLead(criarClienteAdmin(), whatsapp, { leadId, texto, anexo: { caminho, tipo, nome: nomeLimpo, mime }, autor: "usuario", autorId: usuario.id, mensagemId: (data as { id: string }).id });
  atualizar(leadId);
  return r.ok ? { ok: true, id: r.mensagemId } : { ok: false, erro: `Não saiu: ${r.erro}` };
}

export async function marcarConversaComoLida(leadId: string): Promise<ResultadoDaConversa> {
  await exigirUsuario();
  if (!UUID.safeParse(leadId).success) return { ok: false, erro: "Lead inválido." };
  const supabase = await criarClienteServidor();
  const { count } = await supabase.from("lead").update({ nao_lidas: 0 }, { count: "exact" }).eq("id", leadId).gt("nao_lidas", 0);
  // revalidar refaz a árvore inteira: só quando havia não lidas para zerar (abrir o card não pisca mais)
  if (count) revalidatePath("/crm/conversas");
  return { ok: true };
}

/** Pausa a IA neste lead (7 dias) ou devolve a conversa para ela. */
export async function pausarIaNoLead(leadId: string, pausar: boolean): Promise<ResultadoDaConversa> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, "crm.lead.escrever")) return { ok: false, erro: "Você não tem permissão para isso." };
  if (!UUID.safeParse(leadId).success) return { ok: false, erro: "Lead inválido." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("lead").update({ ia_pausada_ate: pausar ? new Date(Date.now() + 7 * 24 * 3_600_000).toISOString() : null }).eq("id", leadId);
  if (error) return { ok: false, erro: "Não deu para mudar a IA neste lead." };
  atualizar(leadId);
  return { ok: true };
}

// ─── o card do lead (0012, no padrão do Venttur) ───────────────────────────────────────────────

/** Um evento do card na conversa ("Lead assumido por Ana"): autor sistema, não vira a última mensagem. */
async function eventoNaConversa(lead: { id: string; empresa_id: string }, texto: string): Promise<void> {
  await criarClienteAdmin().from("mensagem").insert({ empresa_id: lead.empresa_id, lead_id: lead.id, direcao: "saida", autor: "sistema", tipo: "texto", texto: texto.slice(0, 500), status: "enviada" });
}

async function leadComDono(leadId: string): Promise<{ id: string; empresa_id: string; responsavel_id: string | null } | null> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("lead").select("id, empresa_id, responsavel_id").eq("id", leadId).maybeSingle();
  return (data as { id: string; empresa_id: string; responsavel_id: string | null } | null) ?? null;
}

/** "Assumir": o lead sem dono vira de quem clicou; com dono, só o admin assume (como o Venttur). */
export async function assumirLead(leadId: string): Promise<ResultadoDaConversa> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, "crm.lead.escrever")) return { ok: false, erro: "Você não tem permissão para isso." };
  if (!UUID.safeParse(leadId).success) return { ok: false, erro: "Lead inválido." };
  const lead = await leadComDono(leadId);
  if (!lead) return { ok: false, erro: "Lead não encontrado." };
  if (lead.responsavel_id === usuario.id) return { ok: true };
  if (lead.responsavel_id && usuario.papel !== "admin") return { ok: false, erro: "Este lead já tem responsável. Peça para quem cuida dele transferir." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("lead").update({ responsavel_id: usuario.id }).eq("id", leadId);
  if (error) return { ok: false, erro: "Não deu para assumir o lead." };
  await eventoNaConversa(lead, `Lead assumido por ${usuario.nome}`);
  atualizar(leadId);
  revalidatePath("/crm");
  return { ok: true };
}

/** "Transferir": quem cuida do lead (ou o admin) passa para outra pessoa ativa da equipe. */
export async function transferirLead(leadId: string, destinoId: string): Promise<ResultadoDaConversa> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, "crm.lead.escrever")) return { ok: false, erro: "Você não tem permissão para isso." };
  if (!UUID.safeParse(leadId).success || !UUID.safeParse(destinoId).success) return { ok: false, erro: "Dados inválidos." };
  const lead = await leadComDono(leadId);
  if (!lead) return { ok: false, erro: "Lead não encontrado." };
  if (lead.responsavel_id !== usuario.id && usuario.papel !== "admin") return { ok: false, erro: "Só quem cuida do lead (ou o admin) transfere." };
  if (lead.responsavel_id === destinoId) return { ok: true };
  const supabase = await criarClienteServidor();
  const { data: destino } = await supabase.from("usuario").select("id, nome, ativo").eq("id", destinoId).maybeSingle();
  const d = destino as { id: string; nome: string; ativo: boolean } | null;
  if (!d || !d.ativo) return { ok: false, erro: "Escolha alguém ativo da equipe." };
  const { error } = await supabase.from("lead").update({ responsavel_id: d.id }).eq("id", leadId);
  if (error) return { ok: false, erro: "Não deu para transferir o lead." };
  await eventoNaConversa(lead, d.id === usuario.id ? `Lead assumido por ${usuario.nome}` : `Transferido para ${d.nome} por ${usuario.nome}`);
  atualizar(leadId);
  revalidatePath("/crm");
  return { ok: true };
}

export type ModoDaIaNoLead = "ligar" | "desligar" | "pausar_1h";

/** A chave da IA no card: ligar (tira a pausa), desligar neste contato ou pausar 1 h. */
export async function alterarIaNoLead(leadId: string, modo: ModoDaIaNoLead): Promise<ResultadoDaConversa> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, "crm.lead.escrever")) return { ok: false, erro: "Você não tem permissão para isso." };
  if (!UUID.safeParse(leadId).success || !["ligar", "desligar", "pausar_1h"].includes(modo)) return { ok: false, erro: "Dados inválidos." };
  const mudanca =
    modo === "ligar" ? { ia_desligada: false, ia_pausada_ate: null } : modo === "desligar" ? { ia_desligada: true } : { ia_desligada: false, ia_pausada_ate: new Date(Date.now() + 3_600_000).toISOString() };
  const supabase = await criarClienteServidor();
  const { error, count } = await supabase.from("lead").update(mudanca, { count: "exact" }).eq("id", leadId);
  if (error || !count) return { ok: false, erro: "Não deu para mudar a IA neste contato." };
  atualizar(leadId);
  return { ok: true };
}

/** "Atualizar foto do WhatsApp" (forçar) ou a conferência ao abrir o card (só se tiver mais de 7 dias). */
export async function atualizarFotoDoLead(leadId: string, soSeVelha = false): Promise<{ ok: true; mudou: boolean } | { ok: false; erro: string }> {
  await exigirUsuario();
  if (!UUID.safeParse(leadId).success) return { ok: false, erro: "Lead inválido." };
  const whatsapp = clienteDoWhatsapp();
  if (!whatsapp) return { ok: false, erro: SEM_WHATSAPP };
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("lead").select("id, foto_buscada_em").eq("id", leadId).maybeSingle();
  const lead = data as { id: string; foto_buscada_em: string | null } | null;
  if (!lead) return { ok: false, erro: "Lead não encontrado." };
  if (soSeVelha && !fotoVelha(lead.foto_buscada_em)) return { ok: true, mudou: false };
  try {
    const r = await atualizarContatoDoLead(criarClienteAdmin(), whatsapp, leadId, { forcar: true });
    if (r.mudou) atualizar(leadId);
    return { ok: true, mudou: r.mudou };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "A UAZAPI não respondeu." };
  }
}

/** Grava as respostas rápidas da empresa (quem configura o WhatsApp). Vazio = volta às padrão. */
export async function salvarRespostasRapidas(textos: string[]): Promise<ResultadoDaConversa> {
  if (!(await exigirConfigurar())) return { ok: false, erro: "Só quem configura o WhatsApp muda as respostas rápidas." };
  if (!Array.isArray(textos)) return { ok: false, erro: "Dados inválidos." };
  const lista = normalizarRespostas(textos);
  const supabase = await criarClienteServidor();
  const { error: e1 } = await supabase.from("resposta_rapida").delete().not("id", "is", null);
  if (e1) return { ok: false, erro: "Não deu para salvar as respostas rápidas." };
  if (lista.length > 0) {
    const { error: e2 } = await supabase.from("resposta_rapida").insert(lista.map((texto, posicao) => ({ texto, posicao })));
    if (e2) return { ok: false, erro: "Não deu para salvar as respostas rápidas." };
  }
  revalidatePath("/crm/leads", "layout");
  return { ok: true };
}

/** A URL assinada (1 h) de uma mídia que a pessoa pode ver (a RLS da mensagem confere). */
export async function urlDaMidiaNoWhatsapp(mensagemId: string): Promise<string | null> {
  await exigirUsuario();
  if (!UUID.safeParse(mensagemId).success) return null;
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("mensagem").select("midia_caminho, midia_status").eq("id", mensagemId).maybeSingle();
  const m = data as { midia_caminho: string | null; midia_status: string } | null;
  if (!m?.midia_caminho || m.midia_status !== "pronta") return null;
  return urlAssinada(criarClienteAdmin(), m.midia_caminho, 3600);
}

// ─── o número (Configurações › WhatsApp) ─────────────────────────────────────────────────────

async function exigirConfigurar() {
  const usuario = await exigirUsuario();
  return pode(usuario, "crm.whatsapp.configurar") ? usuario : null;
}

/** O endereço do webhook deste sistema (o mesmo que a publicação registrou). */
async function urlDoWebhook(): Promise<string> {
  return `${urlDoSite(await headers())}/api/webhooks/whatsapp`;
}

/** Garante o webhook na instância (sem tocar nos outros); nunca derruba a ação que chamou. */
async function garantirWebhook(whatsapp: ClienteUazapi): Promise<ResultadoDoWebhook | null> {
  try {
    return await whatsapp.garantirWebhook(await urlDoWebhook());
  } catch {
    return null;
  }
}

async function estadoGuardado(): Promise<string | null> {
  const { data } = await criarClienteAdmin().from("whatsapp_canal").select("estado").limit(1).maybeSingle();
  return (data as { estado: string } | null)?.estado ?? null;
}

export async function conectarWhatsapp(): Promise<{ ok: true; situacao: SituacaoDoNumero } | { ok: false; erro: string }> {
  if (!(await exigirConfigurar())) return { ok: false, erro: "Só quem administra o sistema conecta o WhatsApp." };
  const whatsapp = clienteDoWhatsapp();
  if (!whatsapp) return { ok: false, erro: SEM_WHATSAPP };
  try {
    const situacao = await whatsapp.conectar();
    await atualizarEstadoDoCanal(criarClienteAdmin(), situacao.estado, situacao.numero);
    // já conectado (ex.: reconectou sozinho): confere o webhook, como o Venttur
    if (situacao.estado === "conectado") await garantirWebhook(whatsapp);
    return { ok: true, situacao };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "A UAZAPI não respondeu." };
  }
}

export async function situacaoDoWhatsapp(): Promise<{ ok: true; situacao: SituacaoDoNumero } | { ok: false; erro: string }> {
  if (!(await exigirConfigurar())) return { ok: false, erro: "Sem permissão." };
  const whatsapp = clienteDoWhatsapp();
  if (!whatsapp) return { ok: false, erro: SEM_WHATSAPP };
  try {
    const antes = await estadoGuardado();
    const situacao = await whatsapp.situacao();
    await atualizarEstadoDoCanal(criarClienteAdmin(), situacao.estado, situacao.numero);
    if (situacao.estado === "conectado") {
      // acabou de conectar: religa o webhook do sistema na instância (como o Venttur a cada conexão)
      if (antes !== "conectado") await garantirWebhook(whatsapp);
      revalidatePath("/configuracoes/whatsapp");
    }
    return { ok: true, situacao };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "A UAZAPI não respondeu." };
  }
}

export async function desconectarWhatsapp(): Promise<ResultadoDaConversa> {
  if (!(await exigirConfigurar())) return { ok: false, erro: "Só quem administra o sistema desconecta o WhatsApp." };
  const whatsapp = clienteDoWhatsapp();
  if (!whatsapp) return { ok: false, erro: SEM_WHATSAPP };
  try {
    await whatsapp.desconectar();
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "A UAZAPI não respondeu." };
  }
  const admin = criarClienteAdmin();
  await atualizarEstadoDoCanal(admin, "desconectado");
  // desconectar de propósito tira o número (como o Venttur); a queda passageira, não
  await admin.from("whatsapp_canal").update({ numero: null }).not("empresa_id", "is", null);
  revalidatePath("/configuracoes/whatsapp");
  return { ok: true };
}

/** "Conferir o webhook": garante que a UAZAPI manda as mensagens para este sistema. */
export async function conferirWebhookDoWhatsapp(): Promise<{ ok: true; acao: ResultadoDoWebhook["acao"] } | { ok: false; erro: string }> {
  if (!(await exigirConfigurar())) return { ok: false, erro: "Só quem administra o sistema confere o webhook." };
  const whatsapp = clienteDoWhatsapp();
  if (!whatsapp) return { ok: false, erro: SEM_WHATSAPP };
  const r = await garantirWebhook(whatsapp);
  if (!r) return { ok: false, erro: "A UAZAPI não respondeu." };
  if (!r.ok) return { ok: false, erro: `A UAZAPI recusou o webhook (${r.status ?? "sem resposta"}).` };
  return { ok: true, acao: r.acao };
}

const Lembretes = z.object({
  confirmacao_ativa: z.boolean(),
  lembrete_24h_ativo: z.boolean(),
  lembrete_2h_ativo: z.boolean(),
  texto_confirmacao: z.string().trim().min(5).max(1000),
  texto_24h: z.string().trim().min(5).max(1000),
  texto_2h: z.string().trim().min(5).max(1000),
});

export async function salvarLembretesDoWhatsapp(entrada: z.input<typeof Lembretes>): Promise<ResultadoDaConversa> {
  if (!(await exigirConfigurar())) return { ok: false, erro: "Sem permissão." };
  const v = Lembretes.safeParse(entrada);
  if (!v.success) return { ok: false, erro: "Cada texto precisa ter de 5 a 1.000 letras." };
  const supabase = await criarClienteServidor();
  const { error, count } = await supabase.from("whatsapp_lembretes").update(v.data, { count: "exact" }).not("empresa_id", "is", null);
  if (error || !count) return { ok: false, erro: "Não deu para salvar os lembretes." };
  revalidatePath("/configuracoes/whatsapp");
  return { ok: true };
}

const Ia = z.object({
  ativa: z.boolean(),
  nome: z.string().trim().min(1).max(40),
  modelo: z.enum(["claude-sonnet-5-5", "claude-haiku-5-5"]),
  dados_da_empresa: z.string().trim().max(8000).transform((v) => v || null),
  horario: z.string().trim().max(500).transform((v) => v || null),
  teto_dia_usd: z.coerce.number().gt(0).max(200),
});

export async function salvarIaDoWhatsapp(entrada: z.input<typeof Ia>): Promise<ResultadoDaConversa> {
  if (!(await exigirConfigurar())) return { ok: false, erro: "Sem permissão." };
  const v = Ia.safeParse(entrada);
  if (!v.success) return { ok: false, erro: "Confira o nome (até 40 letras), o texto (até 8.000) e o teto (de US$ 0,01 a 200)." };
  const supabase = await criarClienteServidor();
  const { error, count } = await supabase.from("ia_config").update(v.data, { count: "exact" }).not("empresa_id", "is", null);
  if (error || !count) return { ok: false, erro: "Não deu para salvar a IA." };
  revalidatePath("/configuracoes/whatsapp");
  return { ok: true };
}

/** O que a aba Conversa precisa saber ao abrir: se dá para mandar e o estado da IA neste lead. */
export async function estadoDaConversa(leadId: string): Promise<{ configurado: boolean; conectado: boolean; iaAtiva: boolean; iaPausadaAte: string | null; temTelefone: boolean }> {
  await exigirUsuario();
  const supabase = await criarClienteServidor();
  const valido = UUID.safeParse(leadId).success;
  const [canal, ia, lead] = await Promise.all([
    supabase.from("whatsapp_canal").select("estado").limit(1).maybeSingle(),
    supabase.from("ia_config").select("ativa").limit(1).maybeSingle(),
    valido ? supabase.from("lead").select("ia_pausada_ate, telefone_chave").eq("id", leadId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const l = lead.data as { ia_pausada_ate: string | null; telefone_chave: string | null } | null;
  return {
    configurado: !!clienteDoWhatsapp(),
    conectado: (canal.data as { estado?: string } | null)?.estado === "conectado",
    iaAtiva: !!(ia.data as { ativa?: boolean } | null)?.ativa,
    iaPausadaAte: l?.ia_pausada_ate && new Date(l.ia_pausada_ate).getTime() > Date.now() ? l.ia_pausada_ate : null,
    temTelefone: !!l?.telefone_chave,
  };
}
