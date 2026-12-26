"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { exigirUsuario } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { pode } from "@/modulos/registro";
import { centavosDoTexto, telefoneLimpo } from "@/lib/utils/formatos";

// Server Actions do CRM. Toda escrita passa pela RLS do usuário; o banco deriva funil/status da
// etapa e grava a linha do tempo (0002). Devolvem { ok } ou { ok: false, erro } em pt-BR.

export type Resultado = { ok: true; id?: string; mensagem?: string } | { ok: false; erro: string };

const UUID = z.string().uuid();
const texto = (max: number) => z.string().trim().max(max);
const opcional = (max: number) => texto(max).transform((v) => v || null);

function campo(formData: FormData, nome: string): string {
  const v = formData.get(nome);
  return typeof v === "string" ? v : "";
}

/** Toda tela do CRM (quadro, lista, ficha, funis) mostra o novo estado depois da ação. */
function atualizarCrm() {
  revalidatePath("/crm", "layout");
}

function erroDoBanco(e: { code?: string; message?: string } | null | undefined, padrao: string): string {
  if (!e) return padrao;
  switch (e.code) {
    case "P0002":
      return "Essa etapa ou esse lead não existe mais. Recarregue a página.";
    case "42501":
      return "Você não tem permissão para isso.";
    case "23001":
    case "23503":
      return "Há leads ligados a este item. Mova-os antes.";
    case "23505":
      return "Já existe um registro igual.";
    case "23514":
      return "Algum campo está fora do permitido. Confira os valores.";
    default:
      console.error("[crm]", e.code, e.message);
      return padrao;
  }
}

function etiquetasDoTexto(valor: string): string[] {
  return [...new Set(valor.split(/[,;\n]/).map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 20).map((t) => t.slice(0, 30));
}

/**
 * Latência zero das automações: depois da resposta, uma rodada curta do motor (lib/automacoes,
 * frente 10). Import dinâmico e tolerante: o motor confere se o módulo está ligado e nunca lança.
 */
function acordarAutomacoes() {
  after(() =>
    import("@/lib/automacoes/motor")
      .then((m) => m.rodarSePossivel("crm"))
      .catch(() => {}),
  );
}

const LeadSchema = z.object({
  nome: texto(120).min(1, "Dê um nome ao lead."),
  telefone: z.string().trim().max(40).transform((v) => (v ? telefoneLimpo(v) : null)),
  email: z.string().trim().toLowerCase().max(254).transform((v) => v || null).refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v), "E-mail inválido."),
  etapa_id: UUID,
  responsavel_id: z.string().trim().transform((v) => v || null).refine((v) => !v || UUID.safeParse(v).success, "Responsável inválido."),
  origem: opcional(60),
  valor: z.string().trim().transform((v, ctx) => {
    const c = centavosDoTexto(v);
    if (c === null) ctx.addIssue({ code: "custom", message: "Valor inválido." });
    return c ?? 0;
  }),
  etiquetas: z.string().trim().max(600).transform(etiquetasDoTexto),
  observacoes: opcional(4000),
});

/** Cria o lead (formulário do Sheet "Novo lead"). Para `useActionState`. */
export async function criarLead(_anterior: Resultado | null, formData: FormData): Promise<Resultado> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, "crm.lead.escrever")) return { ok: false, erro: "Você não tem permissão para criar leads." };
  const dados = LeadSchema.safeParse({
    nome: campo(formData, "nome"),
    telefone: campo(formData, "telefone"),
    email: campo(formData, "email"),
    etapa_id: campo(formData, "etapa_id"),
    responsavel_id: campo(formData, "responsavel_id"),
    origem: campo(formData, "origem"),
    valor: campo(formData, "valor"),
    etiquetas: campo(formData, "etiquetas"),
    observacoes: campo(formData, "observacoes"),
  });
  if (!dados.success) return { ok: false, erro: dados.error.issues[0]?.message ?? "Confira os campos." };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("lead")
    .insert({ ...dados.data, valor_estimado_centavos: dados.data.valor, valor: undefined })
    .select("id")
    .single();
  if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para criar o lead. Tente de novo.") };
  atualizarCrm();
  acordarAutomacoes();
  return { ok: true, id: data.id, mensagem: "Lead criado." };
}

/** Move o lead de etapa (kanban: arrastar no desktop, "Mover para" no celular). */
export async function moverLead(leadId: string, etapaId: string): Promise<Resultado> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, "crm.lead.escrever")) return { ok: false, erro: "Você não tem permissão para mover leads." };
  if (!UUID.safeParse(leadId).success || !UUID.safeParse(etapaId).success) return { ok: false, erro: "Lead ou etapa inválidos." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.rpc("mover_lead", { p_lead_id: leadId, p_etapa_id: etapaId });
  if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para mover o lead. Tente de novo.") };
  atualizarCrm();
  acordarAutomacoes();
  return { ok: true, id: leadId };
}

/** Edita os campos da ficha (nome, contato, valor, origem, etiquetas, observações; etapa e responsável opcionais). */
export async function editarLead(leadId: string, formData: FormData): Promise<Resultado> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, "crm.lead.escrever")) return { ok: false, erro: "Você não tem permissão para editar leads." };
  if (!UUID.safeParse(leadId).success) return { ok: false, erro: "Lead inválido." };
  const dados = LeadSchema.omit({ etapa_id: true, responsavel_id: true }).safeParse({
    nome: campo(formData, "nome"),
    telefone: campo(formData, "telefone"),
    email: campo(formData, "email"),
    origem: campo(formData, "origem"),
    valor: campo(formData, "valor"),
    etiquetas: campo(formData, "etiquetas"),
    observacoes: campo(formData, "observacoes"),
  });
  if (!dados.success) return { ok: false, erro: dados.error.issues[0]?.message ?? "Confira os campos." };
  const supabase = await criarClienteServidor();
  const { valor, ...resto } = dados.data;
  const { error, count } = await supabase.from("lead").update({ ...resto, valor_estimado_centavos: valor }, { count: "exact" }).eq("id", leadId);
  if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para salvar. Tente de novo.") };
  if (count === 0) return { ok: false, erro: "Lead não encontrado." };
  atualizarCrm();
  return { ok: true, id: leadId, mensagem: "Lead salvo." };
}

export async function trocarResponsavel(leadId: string, usuarioId: string | null): Promise<Resultado> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, "crm.lead.escrever")) return { ok: false, erro: "Você não tem permissão para isso." };
  if (!UUID.safeParse(leadId).success || (usuarioId && !UUID.safeParse(usuarioId).success)) return { ok: false, erro: "Dados inválidos." };
  const supabase = await criarClienteServidor();
  const { error, count } = await supabase.from("lead").update({ responsavel_id: usuarioId }, { count: "exact" }).eq("id", leadId);
  if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para trocar o responsável.") };
  if (count === 0) return { ok: false, erro: "Lead não encontrado." };
  atualizarCrm();
  acordarAutomacoes();
  return { ok: true, id: leadId };
}

export async function adicionarNota(leadId: string, formData: FormData): Promise<Resultado> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, "crm.lead.escrever")) return { ok: false, erro: "Você não tem permissão para anotar." };
  const textoDaNota = campo(formData, "texto").trim().slice(0, 4000);
  if (!UUID.safeParse(leadId).success) return { ok: false, erro: "Lead inválido." };
  if (!textoDaNota) return { ok: false, erro: "Escreva algo na nota." };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.from("lead_nota").insert({ lead_id: leadId, texto: textoDaNota }).select("id").single();
  if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para salvar a nota.") };
  atualizarCrm();
  return { ok: true, id: data.id, mensagem: "Nota adicionada." };
}

export async function apagarNota(notaId: string): Promise<Resultado> {
  await exigirUsuario();
  if (!UUID.safeParse(notaId).success) return { ok: false, erro: "Nota inválida." };
  const supabase = await criarClienteServidor();
  const { error, count } = await supabase.from("lead_nota").delete({ count: "exact" }).eq("id", notaId);
  if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para apagar a nota.") };
  if (count === 0) return { ok: false, erro: "Só quem escreveu a nota (ou um admin) pode apagá-la." };
  atualizarCrm();
  return { ok: true };
}

export async function arquivarLead(leadId: string): Promise<Resultado> {
  return mudarStatus(leadId, "arquivado");
}

export async function reativarLead(leadId: string): Promise<Resultado> {
  return mudarStatus(leadId, "ativo");
}

async function mudarStatus(leadId: string, status: "arquivado" | "ativo"): Promise<Resultado> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, "crm.lead.escrever")) return { ok: false, erro: "Você não tem permissão para isso." };
  if (!UUID.safeParse(leadId).success) return { ok: false, erro: "Lead inválido." };
  const supabase = await criarClienteServidor();
  const { error, count } = await supabase.from("lead").update({ status }, { count: "exact" }).eq("id", leadId);
  if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para mudar o status.") };
  if (count === 0) return { ok: false, erro: "Lead não encontrado." };
  atualizarCrm();
  return { ok: true, id: leadId, mensagem: status === "arquivado" ? "Lead arquivado." : "Lead reativado." };
}

/** Apaga de verdade (só admin pela RLS). Prefira arquivar. */
export async function apagarLead(leadId: string): Promise<Resultado> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, "crm.lead.apagar")) return { ok: false, erro: "Só um admin apaga leads. Você pode arquivar." };
  if (!UUID.safeParse(leadId).success) return { ok: false, erro: "Lead inválido." };
  const supabase = await criarClienteServidor();
  const { error, count } = await supabase.from("lead").delete({ count: "exact" }).eq("id", leadId);
  if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para apagar o lead.") };
  if (count === 0) return { ok: false, erro: "Lead não encontrado." };
  atualizarCrm();
  return { ok: true, mensagem: "Lead apagado." };
}

// --- Funis e etapas (admin) ---------------------------------------------------------------

const NomeSchema = texto(60).min(1, "Dê um nome.");
const TIPOS = ["normal", "ganho", "perdido"] as const;

async function exigirGestorDeFunil(): Promise<Resultado | null> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, "crm.funil.gerenciar")) return { ok: false, erro: "Só um admin mexe em funis e etapas." };
  return null;
}

export async function criarFunil(formData: FormData): Promise<Resultado> {
  const negado = await exigirGestorDeFunil();
  if (negado) return negado;
  const nome = NomeSchema.safeParse(campo(formData, "nome"));
  if (!nome.success) return { ok: false, erro: nome.error.issues[0]?.message ?? "Nome inválido." };
  const supabase = await criarClienteServidor();
  const { data: funil, error } = await supabase.from("funil").insert({ nome: nome.data, posicao: 99 }).select("id").single();
  if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para criar o funil.") };
  // Etapas iniciais para o funil não nascer vazio
  const { error: erroEtapas } = await supabase.from("etapa").insert([
    { funil_id: funil.id, nome: "Novo", posicao: 1, tipo: "normal" },
    { funil_id: funil.id, nome: "Em andamento", posicao: 2, tipo: "normal" },
    { funil_id: funil.id, nome: "Ganho", posicao: 3, tipo: "ganho" },
    { funil_id: funil.id, nome: "Perdido", posicao: 4, tipo: "perdido" },
  ]);
  if (erroEtapas) return { ok: false, erro: erroDoBanco(erroEtapas, "Funil criado, mas as etapas falharam.") };
  atualizarCrm();
  return { ok: true, id: funil.id, mensagem: "Funil criado." };
}

export async function editarFunil(funilId: string, formData: FormData): Promise<Resultado> {
  const negado = await exigirGestorDeFunil();
  if (negado) return negado;
  const nome = NomeSchema.safeParse(campo(formData, "nome"));
  if (!UUID.safeParse(funilId).success || !nome.success) return { ok: false, erro: "Dados inválidos." };
  const supabase = await criarClienteServidor();
  const { error, count } = await supabase.from("funil").update({ nome: nome.data }, { count: "exact" }).eq("id", funilId);
  if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para renomear.") };
  if (count === 0) return { ok: false, erro: "Funil não encontrado." };
  atualizarCrm();
  return { ok: true, mensagem: "Funil renomeado." };
}

export async function definirFunilPadrao(funilId: string): Promise<Resultado> {
  const negado = await exigirGestorDeFunil();
  if (negado) return negado;
  if (!UUID.safeParse(funilId).success) return { ok: false, erro: "Funil inválido." };
  const supabase = await criarClienteServidor();
  // o índice único só deixa um padrão: tira o atual primeiro
  const { error: e1 } = await supabase.from("funil").update({ padrao: false }).eq("padrao", true);
  if (e1) return { ok: false, erro: erroDoBanco(e1, "Não deu para trocar o funil padrão.") };
  const { error: e2, count } = await supabase.from("funil").update({ padrao: true }, { count: "exact" }).eq("id", funilId);
  if (e2) return { ok: false, erro: erroDoBanco(e2, "Não deu para trocar o funil padrão.") };
  if (count === 0) return { ok: false, erro: "Funil não encontrado." };
  atualizarCrm();
  return { ok: true, mensagem: "Funil padrão trocado." };
}

export async function apagarFunil(funilId: string): Promise<Resultado> {
  const negado = await exigirGestorDeFunil();
  if (negado) return negado;
  if (!UUID.safeParse(funilId).success) return { ok: false, erro: "Funil inválido." };
  const supabase = await criarClienteServidor();
  const { error, count } = await supabase.from("funil").delete({ count: "exact" }).eq("id", funilId).eq("padrao", false);
  if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para apagar o funil.") };
  if (count === 0) return { ok: false, erro: "O funil padrão não pode ser apagado; defina outro como padrão antes." };
  atualizarCrm();
  return { ok: true, mensagem: "Funil apagado." };
}

export async function criarEtapa(funilId: string, formData: FormData): Promise<Resultado> {
  const negado = await exigirGestorDeFunil();
  if (negado) return negado;
  const nome = NomeSchema.safeParse(campo(formData, "nome"));
  const tipo = z.enum(TIPOS).safeParse(campo(formData, "tipo") || "normal");
  if (!UUID.safeParse(funilId).success || !nome.success || !tipo.success) return { ok: false, erro: "Dados inválidos." };
  const supabase = await criarClienteServidor();
  const { data: ultimas } = await supabase.from("etapa").select("posicao").eq("funil_id", funilId).order("posicao", { ascending: false }).limit(1);
  const posicao = ((ultimas?.[0] as { posicao: number } | undefined)?.posicao ?? 0) + 1;
  const { data, error } = await supabase.from("etapa").insert({ funil_id: funilId, nome: nome.data, tipo: tipo.data, posicao }).select("id").single();
  if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para criar a etapa.") };
  atualizarCrm();
  return { ok: true, id: data.id, mensagem: "Etapa criada." };
}

export async function editarEtapa(etapaId: string, formData: FormData): Promise<Resultado> {
  const negado = await exigirGestorDeFunil();
  if (negado) return negado;
  const nome = NomeSchema.safeParse(campo(formData, "nome"));
  const tipo = z.enum(TIPOS).safeParse(campo(formData, "tipo") || "normal");
  if (!UUID.safeParse(etapaId).success || !nome.success || !tipo.success) return { ok: false, erro: "Dados inválidos." };
  const supabase = await criarClienteServidor();
  const { error, count } = await supabase.from("etapa").update({ nome: nome.data, tipo: tipo.data }, { count: "exact" }).eq("id", etapaId);
  if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para salvar a etapa.") };
  if (count === 0) return { ok: false, erro: "Etapa não encontrada." };
  atualizarCrm();
  return { ok: true, mensagem: "Etapa salva." };
}

export async function apagarEtapa(etapaId: string): Promise<Resultado> {
  const negado = await exigirGestorDeFunil();
  if (negado) return negado;
  if (!UUID.safeParse(etapaId).success) return { ok: false, erro: "Etapa inválida." };
  const supabase = await criarClienteServidor();
  const { error, count } = await supabase.from("etapa").delete({ count: "exact" }).eq("id", etapaId);
  if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para apagar a etapa.") };
  if (count === 0) return { ok: false, erro: "Etapa não encontrada." };
  atualizarCrm();
  return { ok: true, mensagem: "Etapa apagada." };
}

/** Troca de posição com a vizinha (direcao -1 sobe, +1 desce). */
export async function moverEtapa(etapaId: string, direcao: -1 | 1): Promise<Resultado> {
  const negado = await exigirGestorDeFunil();
  if (negado) return negado;
  if (!UUID.safeParse(etapaId).success) return { ok: false, erro: "Etapa inválida." };
  const supabase = await criarClienteServidor();
  const { data: atual } = await supabase.from("etapa").select("id, funil_id, posicao").eq("id", etapaId).maybeSingle();
  if (!atual) return { ok: false, erro: "Etapa não encontrada." };
  const { data: lista } = await supabase.from("etapa").select("id, posicao").eq("funil_id", atual.funil_id).order("posicao");
  const ordenada = (lista ?? []) as { id: string; posicao: number }[];
  const i = ordenada.findIndex((e) => e.id === etapaId);
  const vizinha = ordenada[i + direcao];
  if (i < 0 || !vizinha) return { ok: true };
  // renumera tudo para a ordem nova (evita colisões de posicao)
  const nova = [...ordenada];
  nova[i] = vizinha;
  nova[i + direcao] = ordenada[i]!;
  for (const [indice, e] of nova.entries()) {
    const { error } = await supabase.from("etapa").update({ posicao: indice + 1 }).eq("id", e.id);
    if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para reordenar.") };
  }
  atualizarCrm();
  return { ok: true };
}
