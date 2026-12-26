// Automações: a seção "se" — condições sobre o lead, avaliadas em TS (sem RPC).
// 7 operadores: igual, diferente, contem, maior, menor, vazio, preenchido.

import type { CampoDaCondicao, Condicao, Condicoes, Lead } from "./tipos";

export const ROTULO_DO_CAMPO: Record<CampoDaCondicao, string> = {
  origem: "Origem",
  valor_estimado_centavos: "Valor estimado (R$)",
  etiquetas: "Etiquetas",
  responsavel_id: "Responsável",
  funil_id: "Funil",
  status: "Status",
};

export const ROTULO_DO_OPERADOR = {
  igual: "é",
  diferente: "não é",
  contem: "contém",
  maior: "é maior que",
  menor: "é menor que",
  vazio: "está vazio",
  preenchido: "está preenchido",
} as const;

/** Operadores que fazem sentido para cada campo (o editor só oferece esses). */
export const OPERADORES_DO_CAMPO: Record<CampoDaCondicao, Condicao["op"][]> = {
  origem: ["igual", "diferente", "contem", "vazio", "preenchido"],
  valor_estimado_centavos: ["igual", "diferente", "maior", "menor", "vazio", "preenchido"],
  etiquetas: ["contem", "vazio", "preenchido"],
  responsavel_id: ["igual", "diferente", "vazio", "preenchido"],
  funil_id: ["igual", "diferente"],
  status: ["igual", "diferente"],
};

const normalizar = (v: unknown): string =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

function valorDoLead(lead: Lead, campo: CampoDaCondicao): unknown {
  switch (campo) {
    case "origem":
      return lead.origem;
    case "valor_estimado_centavos":
      return lead.valor_estimado_centavos;
    case "etiquetas":
      return lead.etiquetas ?? [];
    case "responsavel_id":
      return lead.responsavel_id;
    case "funil_id":
      return lead.funil_id;
    case "status":
      return lead.status;
    default:
      return null;
  }
}

const vazio = (v: unknown): boolean => v === null || v === undefined || (typeof v === "string" && v.trim() === "") || (Array.isArray(v) && v.length === 0);

/**
 * O valor da condição em reais vira centavos para comparar com valor_estimado_centavos
 * ("1500" ou "1500,50" → 150050). Outros campos comparam o texto normalizado.
 */
function numeroDaCondicao(valor: unknown): number {
  if (typeof valor === "number") return valor;
  const t = String(valor ?? "").replace(/\./g, "").replace(",", ".").trim();
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

/** Uma condição contra o lead. */
export function condicaoBate(c: Condicao, lead: Lead): boolean {
  const v = valorDoLead(lead, c.campo);
  if (c.op === "vazio") return vazio(v);
  if (c.op === "preenchido") return !vazio(v);
  if (c.campo === "valor_estimado_centavos") {
    const atual = typeof v === "number" ? v : NaN;
    const alvo = Math.round(numeroDaCondicao(c.valor) * 100);
    if (!Number.isFinite(atual) || !Number.isFinite(alvo)) return c.op === "diferente";
    if (c.op === "igual") return atual === alvo;
    if (c.op === "diferente") return atual !== alvo;
    if (c.op === "maior") return atual > alvo;
    if (c.op === "menor") return atual < alvo;
    return false;
  }
  if (Array.isArray(v)) {
    const alvo = normalizar(c.valor);
    const tem = v.some((x) => normalizar(x) === alvo || (alvo && normalizar(x).includes(alvo)));
    if (c.op === "contem" || c.op === "igual") return tem;
    if (c.op === "diferente") return !tem;
    return false;
  }
  const atual = normalizar(v);
  const alvo = normalizar(c.valor);
  switch (c.op) {
    case "igual":
      return atual === alvo;
    case "diferente":
      return atual !== alvo;
    case "contem":
      return alvo !== "" && atual.includes(alvo);
    case "maior":
      return numeroDaCondicao(v) > numeroDaCondicao(c.valor);
    case "menor":
      return numeroDaCondicao(v) < numeroDaCondicao(c.valor);
    default:
      return false;
  }
}

export interface ResultadoDasCondicoes {
  ok: boolean;
  /** Índice das condições que não bateram (para o "por que não rodou" e o teste). */
  falharam: number[];
}

/** Todas (and) ou alguma (or). Sem condições, passa. */
export function avaliarCondicoes(condicoes: Condicoes | null | undefined, lead: Lead): ResultadoDasCondicoes {
  const items = condicoes?.items ?? [];
  if (items.length === 0) return { ok: true, falharam: [] };
  const resultados = items.map((c) => condicaoBate(c, lead));
  const falharam = resultados.flatMap((r, i) => (r ? [] : [i]));
  const ok = condicoes?.op === "or" ? resultados.some(Boolean) : resultados.every(Boolean);
  return { ok, falharam };
}

/** "Origem é site", "Valor estimado é maior que 1.500", para o cartão e o histórico. */
export function fraseDaCondicao(c: Condicao, nomes: { usuarios?: Map<string, string>; funis?: Map<string, string> } = {}): string {
  const campo = ROTULO_DO_CAMPO[c.campo];
  const op = ROTULO_DO_OPERADOR[c.op];
  if (c.op === "vazio" || c.op === "preenchido") return `${campo} ${op}`;
  let valor = String(c.valor ?? "");
  if (c.campo === "responsavel_id") valor = nomes.usuarios?.get(valor) ?? valor;
  if (c.campo === "funil_id") valor = nomes.funis?.get(valor) ?? valor;
  if (c.campo === "valor_estimado_centavos") {
    const n = numeroDaCondicao(c.valor);
    if (Number.isFinite(n)) valor = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n);
  }
  return `${campo} ${op} ${valor}`;
}
