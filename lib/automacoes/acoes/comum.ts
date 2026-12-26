// Automações: o que as ações dividem — o contexto que o motor e o "Testar com um
// lead" passam a cada ação e os ajudantes de texto.

import type { Banco } from "../banco";
import type { Destinatario, Lead, Passo, Pessoa, ResumoDoEvento, TipoDeGatilho } from "../tipos";

export interface Log {
  info?: (...a: unknown[]) => void;
  warn?: (...a: unknown[]) => void;
  error?: (...a: unknown[]) => void;
}

export interface ContextoDaAcao {
  banco: Banco;
  agora: () => Date;
  log: Log;
  fetch: typeof fetch;
  empresaId: string;
  automacao: { id: string; nome: string; donoId: string | null; gatilhoTipo: TipoDeGatilho | null };
  /** null no "Testar com um lead" (nada é gravado). */
  execucao: { id: string; profundidade: number } | null;
  passo: Passo;
  indice: number;
  tentativa: number;
  lead: Lead;
  vars: Record<string, string>;
  evento: ResumoDoEvento | null;
  simulacao: boolean;
  /** URL pública do sistema (links dos avisos) e o segredo do webhook de saída. */
  siteUrl: string;
  segredoDoWebhook: string | null;
}

export type Preparo<P> =
  | { pular: true; codigo: string | null; motivo: string | null }
  | { pular?: false; plano: P; previa: string | null; texto: string; alertas: string[] };

export interface Acao<P = unknown> {
  tipo: Passo["tipo"];
  /** Fala com fora do sistema (um envio interrompido não pode ser repetido às cegas). */
  externa: boolean;
  idempotente: boolean;
  /** ms antes de cada nova tentativa. */
  esperas: number[];
  maxTentativas: (passo: Passo) => number;
  /** SÓ LÊ (o "Testar com um lead" chama só ela). */
  preparar: (ctx: ContextoDaAcao) => Promise<Preparo<P>>;
  aplicar: (plano: P, ctx: ContextoDaAcao) => Promise<{ resultado: Record<string, unknown> }>;
}

/** Texto curto para as frases do histórico e do teste. */
export function cortar(texto: unknown, max = 80): string {
  const t = String(texto ?? "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export const nomeDoLead = (lead: Lead): string => String(lead.nome ?? "").trim() || "o lead";

/** O passo não se aplica a este lead (não é falha): fica "pulado" e a automação segue. */
export const pular = <P>(codigo: string | null, motivo: string | null = null): Preparo<P> => ({ pular: true, codigo, motivo });

/** Lista "Ana, Bruno e Carla". */
export function emLista(nomes: (string | null | undefined)[]): string {
  const l = nomes.filter((n): n is string => !!n);
  if (l.length <= 1) return l[0] ?? "";
  return `${l.slice(0, -1).join(", ")} e ${l[l.length - 1]}`;
}

/**
 * O id de um destinatário: o responsável do lead, quem criou a automação (ou o dono
 * da empresa, se quem criou saiu) ou alguém escolhido. null = não tem.
 */
export async function resolverDestinatario(d: Destinatario | null | undefined, ctx: Pick<ContextoDaAcao, "banco" | "empresaId" | "automacao" | "lead">): Promise<string | null> {
  if (!d) return null;
  if (d.tipo === "responsavel_do_lead") return ctx.lead.responsavel_id ?? null;
  if (d.tipo === "usuario") return d.id || null;
  if (d.tipo === "dono") {
    if (ctx.automacao.donoId) {
      const m = await ctx.banco.usuarios(ctx.empresaId, [ctx.automacao.donoId]);
      const p = m.get(ctx.automacao.donoId);
      if (p?.ativo) return p.id;
    }
    const e = await ctx.banco.empresa(ctx.empresaId);
    return e?.dono_id ?? null;
  }
  return null;
}

/** A pessoa existe, é desta empresa e está ativa? */
export async function conferirPessoa(id: string | null, ctx: Pick<ContextoDaAcao, "banco" | "empresaId">): Promise<{ ok: true; pessoa: Pessoa } | { ok: false; codigo: "PESSOA_INATIVA" }> {
  if (!id) return { ok: false, codigo: "PESSOA_INATIVA" };
  const m = await ctx.banco.usuarios(ctx.empresaId, [id]);
  const p = m.get(id);
  if (!p || !p.ativo) return { ok: false, codigo: "PESSOA_INATIVA" };
  return { ok: true, pessoa: p };
}

export function linkDoLead(ctx: Pick<ContextoDaAcao, "siteUrl" | "lead">): string {
  const base = (ctx.siteUrl ?? "").replace(/\/$/, "");
  return `${base}/crm/leads/${ctx.lead.id}`;
}
