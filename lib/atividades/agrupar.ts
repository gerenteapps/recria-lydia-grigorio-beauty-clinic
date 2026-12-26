// Agrupa as atividades em Hoje · Atrasadas · Próximas · Feitas no fuso da empresa
// (padrão America/Sao_Paulo). "Hoje" é o dia civil no fuso, não em UTC: uma tarefa que
// vence às 23:30 de SP ainda é de hoje mesmo que em UTC já seja amanhã.
// Puro e testável; a tela e o KPI usam.

import { FUSO_PADRAO, type DiaCivil, chaveDoDia, diaCivilNoFuso, diasEntre, formatarDataCurta, formatarHora, horaDeParede } from "@/lib/agenda/fuso";

export type StatusAtividade = "pendente" | "feita" | "cancelada";

export interface AtividadeAgrupavel {
  id: string;
  status: StatusAtividade;
  /** Prazo (ISO ou Date); nulo = sem prazo. */
  vence_em: string | Date | null;
  /** 1 urgente · 2 alta · 3 normal · 4 baixa */
  prioridade: number;
  concluida_em?: string | Date | null;
  criado_em?: string | Date | null;
}

export interface Grupos<T> {
  hoje: T[];
  atrasadas: T[];
  proximas: T[];
  feitas: T[];
}

export type NomeDoGrupo = keyof Grupos<unknown>;

function instante(v: string | Date | null | undefined): number | null {
  if (!v) return null;
  const t = v instanceof Date ? v.getTime() : new Date(v).getTime();
  return Number.isFinite(t) ? t : null;
}

/** Em que grupo a atividade cai, dado o dia civil de hoje no fuso. */
export function grupoDe(a: AtividadeAgrupavel, hoje: DiaCivil, fuso = FUSO_PADRAO): NomeDoGrupo | null {
  if (a.status === "cancelada") return null;
  if (a.status === "feita") return "feitas";
  const t = instante(a.vence_em);
  if (t === null) return "hoje"; // sem prazo pede atenção agora
  const dias = diasEntre(hoje, diaCivilNoFuso(new Date(t), fuso));
  if (dias < 0) return "atrasadas";
  if (dias === 0) return "hoje";
  return "proximas";
}

function porPrazo(a: AtividadeAgrupavel, b: AtividadeAgrupavel): number {
  const ta = instante(a.vence_em);
  const tb = instante(b.vence_em);
  if (ta === null && tb === null) return 0;
  if (ta === null) return 1;
  if (tb === null) return -1;
  return ta - tb;
}

function porPrioridadeEPrazo(a: AtividadeAgrupavel, b: AtividadeAgrupavel): number {
  return a.prioridade - b.prioridade || porPrazo(a, b);
}

function porConclusaoRecente(a: AtividadeAgrupavel, b: AtividadeAgrupavel): number {
  return (instante(b.concluida_em) ?? 0) - (instante(a.concluida_em) ?? 0);
}

/**
 * Hoje · Atrasadas · Próximas · Feitas. Canceladas ficam de fora.
 * Atrasadas e Próximas em ordem de prazo; Hoje por prioridade (urgente primeiro) e
 * depois prazo; Feitas da mais recente para a mais antiga.
 */
export function agrupar<T extends AtividadeAgrupavel>(atividades: T[], agora: Date, fuso = FUSO_PADRAO): Grupos<T> {
  const hoje = diaCivilNoFuso(agora, fuso);
  const grupos: Grupos<T> = { hoje: [], atrasadas: [], proximas: [], feitas: [] };
  for (const a of atividades) {
    const g = grupoDe(a, hoje, fuso);
    if (g) grupos[g].push(a);
  }
  grupos.atrasadas.sort(porPrazo);
  grupos.hoje.sort(porPrioridadeEPrazo);
  grupos.proximas.sort(porPrazo);
  grupos.feitas.sort(porConclusaoRecente);
  return grupos;
}

/** Prazo padrão da adição rápida: hoje às 18:00 no fuso (fim do expediente). */
export function prazoHoje(agora: Date, fuso = FUSO_PADRAO, hhmm = "18:00"): Date {
  return horaDeParede(diaCivilNoFuso(agora, fuso), hhmm, fuso);
}

/** "Hoje, 14:00" · "Ontem" · "Amanhã, 09:00" · "há 3 dias" · "12/06" · "Sem prazo". */
export function rotuloDoPrazo(venceEm: string | Date | null, agora: Date, fuso = FUSO_PADRAO): string {
  const t = instante(venceEm);
  if (t === null) return "Sem prazo";
  const alvo = new Date(t);
  const dias = diasEntre(diaCivilNoFuso(agora, fuso), diaCivilNoFuso(alvo, fuso));
  const hora = formatarHora(alvo, fuso);
  if (dias === 0) return `Hoje, ${hora}`;
  if (dias === 1) return `Amanhã, ${hora}`;
  if (dias === -1) return "Ontem";
  if (dias < -1 && dias >= -30) return `há ${-dias} dias`;
  return formatarDataCurta(alvo, fuso);
}

/** Chave do dia (fuso) de um prazo: agrupa por dia na tela. */
export function chaveDoPrazo(venceEm: string | Date | null, fuso = FUSO_PADRAO): string | null {
  const t = instante(venceEm);
  return t === null ? null : chaveDoDia(diaCivilNoFuso(new Date(t), fuso));
}

export const PRIORIDADES: Record<1 | 2 | 3 | 4, { rotulo: string; curto: string }> = {
  1: { rotulo: "Urgente", curto: "P1" },
  2: { rotulo: "Alta", curto: "P2" },
  3: { rotulo: "Normal", curto: "P3" },
  4: { rotulo: "Baixa", curto: "P4" },
};

export function prioridadeValida(v: unknown): 1 | 2 | 3 | 4 {
  const n = Number(v);
  return n === 1 || n === 2 || n === 3 || n === 4 ? n : 3;
}
