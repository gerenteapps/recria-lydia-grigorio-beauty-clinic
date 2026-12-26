import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cabecalhoDoEmail } from "@/lib/email/marca";
import { emailHabilitado, enviarEmail, escaparHtml } from "@/lib/email/resend";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { FUSO_PADRAO, chaveDoDia, diaCivilNoFuso, formatarHora, fusoValido } from "./fuso";

// Lembretes de compromisso, chamados por POST /api/tarefas/lembretes (pg_cron
// recria-lembretes, a cada 5 min). Para cada compromisso agendado/confirmado que começa
// nos próximos 60 min e ainda não tem lembrete_enviado_em:
//   1. reivindica (update … where lembrete_enviado_em is null): uma vez só, mesmo com
//      duas execuções ao mesmo tempo;
//   2. cria a notificação em app para o responsável (ou para os admins, se não há);
//   3. manda e-mail pela lib/email (Resend) se RESEND_API_KEY e EMAIL_DE existirem (opcional).
// Roda com a chave secreta: não há sessão no cron.

export interface OpcoesDosLembretes {
  agora?: Date;
  /** Janela à frente, em minutos (padrão 60). */
  janelaMin?: number;
  /** Tolerância para trás: compromissos que começaram há poucos minutos ainda avisam. */
  atrasoMin?: number;
  /** Máximo de compromissos por execução (padrão 200). */
  lote?: number;
  admin?: SupabaseClient;
  enviarEmail?: EnviadorDeEmail | null;
}

export interface ResultadoDosLembretes {
  candidatos: number;
  reivindicados: number;
  notificacoes: number;
  emails: number;
  erros: string[];
}

export type EnviadorDeEmail = (mensagem: { para: string; assunto: string; texto: string }) => Promise<void>;

interface CompromissoDoLembrete {
  id: string;
  empresa_id: string;
  titulo: string;
  inicio_em: string;
  fim_em: string;
  responsavel_id: string | null;
  lead: { nome: string } | null;
}

interface Destinatario {
  id: string;
  nome: string;
  email: string;
}

export async function enviarLembretes(opcoes: OpcoesDosLembretes = {}): Promise<ResultadoDosLembretes> {
  const admin = opcoes.admin ?? criarClienteAdmin();
  const agora = opcoes.agora ?? new Date();
  const janela = (opcoes.janelaMin ?? 60) * 60_000;
  const atraso = (opcoes.atrasoMin ?? 5) * 60_000;
  const lote = Math.min(Math.max(1, opcoes.lote ?? 200), 1000);
  const enviarEmail = opcoes.enviarEmail === undefined ? enviadorPadrao() : opcoes.enviarEmail;
  const resultado: ResultadoDosLembretes = { candidatos: 0, reivindicados: 0, notificacoes: 0, emails: 0, erros: [] };

  const { data: candidatos, error } = await admin
    .from("compromisso")
    .select("id, empresa_id, titulo, inicio_em, fim_em, responsavel_id, lead:lead_id(nome)")
    .in("status", ["agendado", "confirmado"])
    .is("lembrete_enviado_em", null)
    .gte("inicio_em", new Date(agora.getTime() - atraso).toISOString())
    .lte("inicio_em", new Date(agora.getTime() + janela).toISOString())
    .order("inicio_em", { ascending: true })
    .limit(lote);
  if (error) {
    resultado.erros.push(`leitura: ${error.message}`);
    return resultado;
  }
  const lista = (candidatos ?? []) as unknown as CompromissoDoLembrete[];
  resultado.candidatos = lista.length;
  if (lista.length === 0) return resultado;

  // 1. Reivindica: só quem ainda estava sem carimbo entra (uma vez só)
  const { data: reivindicados, error: erroCarimbo } = await admin
    .from("compromisso")
    .update({ lembrete_enviado_em: agora.toISOString() })
    .in("id", lista.map((c) => c.id))
    .is("lembrete_enviado_em", null)
    .select("id");
  if (erroCarimbo) {
    resultado.erros.push(`carimbo: ${erroCarimbo.message}`);
    return resultado;
  }
  const idsReivindicados = new Set(((reivindicados ?? []) as { id: string }[]).map((r) => r.id));
  const meus = lista.filter((c) => idsReivindicados.has(c.id));
  resultado.reivindicados = meus.length;
  if (meus.length === 0) return resultado;

  // Fuso por empresa (regra geral) e admins por empresa, numa ida só cada
  const empresas = [...new Set(meus.map((c) => c.empresa_id))];
  const [fusos, admins, responsaveis] = await Promise.all([
    fusosDasEmpresas(admin, empresas),
    adminsDasEmpresas(admin, empresas),
    pessoasPorId(admin, meus.map((c) => c.responsavel_id).filter((id): id is string => Boolean(id))),
  ]);

  // 2. Notificações em app
  const notificacoes: { empresa_id: string; usuario_id: string; tipo: string; titulo: string; corpo: string; link: string }[] = [];
  const emails: { para: string; assunto: string; texto: string }[] = [];
  for (const c of meus) {
    const fuso = fusos.get(c.empresa_id) ?? FUSO_PADRAO;
    const inicio = new Date(c.inicio_em);
    const hora = formatarHora(inicio, fuso);
    const destinatarios: Destinatario[] = c.responsavel_id && responsaveis.get(c.responsavel_id) ? [responsaveis.get(c.responsavel_id)!] : (admins.get(c.empresa_id) ?? []);
    const comLead = c.lead?.nome ? ` com ${c.lead.nome}` : "";
    const titulo = `Compromisso às ${hora}: ${c.titulo}`.slice(0, 140);
    const corpo = `${c.titulo}${comLead} começa às ${hora} (até ${formatarHora(new Date(c.fim_em), fuso)}).`.slice(0, 2000);
    const link = `/agenda?dia=${chaveDoDia(diaCivilNoFuso(inicio, fuso))}`;
    for (const d of destinatarios) {
      notificacoes.push({ empresa_id: c.empresa_id, usuario_id: d.id, tipo: "lembrete_compromisso", titulo, corpo, link });
      if (d.email) emails.push({ para: d.email, assunto: titulo, texto: `Olá, ${d.nome}.\n\n${corpo}\n\nAbra a agenda: ${link}` });
    }
  }
  if (notificacoes.length) {
    const { error: erroNotificacao } = await admin.from("notificacao").insert(notificacoes);
    if (erroNotificacao) resultado.erros.push(`notificacao: ${erroNotificacao.message}`);
    else resultado.notificacoes = notificacoes.length;
  }

  // 3. E-mail (opcional)
  if (enviarEmail && emails.length) {
    const envios = await Promise.allSettled(emails.map((m) => enviarEmail(m)));
    for (const e of envios) {
      if (e.status === "fulfilled") resultado.emails++;
      else resultado.erros.push(`email: ${e.reason instanceof Error ? e.reason.message : String(e.reason)}`);
    }
  }
  return resultado;
}

async function fusosDasEmpresas(admin: SupabaseClient, empresas: string[]): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  const { data } = await admin.from("regra_agenda").select("empresa_id, fuso").in("empresa_id", empresas).is("responsavel_id", null);
  for (const r of (data ?? []) as { empresa_id: string; fuso: string }[]) mapa.set(r.empresa_id, fusoValido(r.fuso) ? r.fuso : FUSO_PADRAO);
  return mapa;
}

async function adminsDasEmpresas(admin: SupabaseClient, empresas: string[]): Promise<Map<string, Destinatario[]>> {
  const mapa = new Map<string, Destinatario[]>();
  const { data } = await admin.from("usuario").select("id, nome, email, empresa_id").in("empresa_id", empresas).eq("papel", "admin").eq("ativo", true);
  for (const u of (data ?? []) as (Destinatario & { empresa_id: string })[]) {
    const lista = mapa.get(u.empresa_id) ?? [];
    lista.push({ id: u.id, nome: u.nome, email: u.email });
    mapa.set(u.empresa_id, lista);
  }
  return mapa;
}

async function pessoasPorId(admin: SupabaseClient, ids: string[]): Promise<Map<string, Destinatario>> {
  const mapa = new Map<string, Destinatario>();
  if (ids.length === 0) return mapa;
  const { data } = await admin.from("usuario").select("id, nome, email").in("id", [...new Set(ids)]).eq("ativo", true);
  for (const u of (data ?? []) as Destinatario[]) mapa.set(u.id, u);
  return mapa;
}

/** E-mail pela lib/email da base (Resend). Sem RESEND_API_KEY e EMAIL_DE, não manda e-mail. */
function enviadorPadrao(): EnviadorDeEmail | null {
  if (!emailHabilitado()) return null;
  return async ({ para, assunto, texto }) => {
    const r = await enviarEmail({ para, assunto, html: `${cabecalhoDoEmail()}<p>${escaparHtml(texto).replace(/\n/g, "<br>")}</p>`, texto });
    if (!r.ok) throw new Error(`e-mail ${r.motivo}${r.detalhe ? `: ${r.detalhe}` : ""}`);
  };
}
