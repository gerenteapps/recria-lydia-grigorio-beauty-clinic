// Período do Início (as abas Hoje · 7D · 30D · 90D do workspace, em ?periodo= na URL): o intervalo
// atual, o anterior de mesmo tamanho (para a variação) e os baldes da sparkline, sempre no fuso de
// São Paulo (o dia civil, não o UTC). Puro e testável; os módulos só leem.
import { FUSO_PADRAO, diaCivilNoFuso, inicioDoDia, somarDias } from "@/lib/agenda/fuso";

export const PERIODOS_DO_INICIO = ["hoje", "7d", "30d", "90d"] as const;
export type PeriodoDoInicio = (typeof PERIODOS_DO_INICIO)[number];
export const PERIODO_PADRAO: PeriodoDoInicio = "30d";

export interface Balde {
  inicio: Date;
  fim: Date;
}

export interface IntervaloDoPeriodo {
  periodo: PeriodoDoInicio;
  /** "Hoje", "7D", "30D", "90D" (sufixo dos rótulos: "Receita · 30D"). */
  rotulo: string;
  /** Frase da comparação: "vs. ontem até esta hora", "vs. os 30 dias anteriores". */
  comparacao: string;
  inicio: Date;
  fim: Date;
  anteriorInicio: Date;
  anteriorFim: Date;
  /** Horas de hoje (Hoje) ou dias civis (7D, 30D, 90D), em ordem, o último terminando em `fim`. */
  baldes: Balde[];
}

const DIAS: Record<Exclude<PeriodoDoInicio, "hoje">, number> = { "7d": 7, "30d": 30, "90d": 90 };
const HORA = 3_600_000;

export function lerPeriodo(valor: string | string[] | undefined | null): PeriodoDoInicio {
  const v = Array.isArray(valor) ? valor[0] : valor;
  return (PERIODOS_DO_INICIO as readonly string[]).includes(v ?? "") ? (v as PeriodoDoInicio) : PERIODO_PADRAO;
}

export function intervaloDoPeriodo(periodo: PeriodoDoInicio, agora: Date, fuso = FUSO_PADRAO): IntervaloDoPeriodo {
  const hoje = diaCivilNoFuso(agora, fuso);
  if (periodo === "hoje") {
    const inicio = inicioDoDia(hoje, fuso);
    const baldes: Balde[] = [];
    for (let t = inicio.getTime(); t < agora.getTime(); t += HORA) baldes.push({ inicio: new Date(t), fim: new Date(Math.min(t + HORA, agora.getTime())) });
    if (baldes.length === 0) baldes.push({ inicio, fim: agora });
    const ontem = inicioDoDia(somarDias(hoje, -1), fuso);
    return { periodo, rotulo: "Hoje", comparacao: "vs. ontem até esta hora", inicio, fim: agora, anteriorInicio: ontem, anteriorFim: new Date(ontem.getTime() + (agora.getTime() - inicio.getTime())), baldes };
  }
  const n = DIAS[periodo];
  const primeiro = somarDias(hoje, -(n - 1));
  const inicio = inicioDoDia(primeiro, fuso);
  const baldes = Array.from({ length: n }, (_, i) => {
    const comeco = inicioDoDia(somarDias(primeiro, i), fuso);
    const fim = i === n - 1 ? agora : inicioDoDia(somarDias(primeiro, i + 1), fuso);
    return { inicio: comeco, fim };
  });
  const anteriorInicio = inicioDoDia(somarDias(primeiro, -n), fuso);
  return { periodo, rotulo: periodo.toUpperCase(), comparacao: `vs. os ${n} dias anteriores`, inicio, fim: agora, anteriorInicio, anteriorFim: inicio, baldes };
}

/** Em que balde cai o instante (índice), ou -1 fora do período. */
export function indiceDoBalde(baldes: readonly Balde[], instante: Date | string): number {
  const t = typeof instante === "string" ? new Date(instante).getTime() : instante.getTime();
  if (!Number.isFinite(t)) return -1;
  for (let i = 0; i < baldes.length; i++) if (t >= baldes[i]!.inicio.getTime() && t < baldes[i]!.fim.getTime()) return i;
  const ultimo = baldes[baldes.length - 1];
  return ultimo && t === ultimo.fim.getTime() ? baldes.length - 1 : -1;
}

/** Soma de `valor` por balde (receita por dia, tarefas concluídas por hora…). */
export function somarPorBalde<T>(itens: readonly T[], baldes: readonly Balde[], quando: (item: T) => Date | string | null | undefined, valor: (item: T) => number = () => 1): number[] {
  const serie = baldes.map(() => 0);
  for (const item of itens) {
    const q = quando(item);
    if (!q) continue;
    const i = indiceDoBalde(baldes, q);
    if (i >= 0) serie[i]! += valor(item);
  }
  return serie;
}

/** Quantos estavam "vivos" no fim de cada balde (assinantes ativos, negócios abertos). */
export function contarVivosPorBalde<T>(itens: readonly T[], baldes: readonly Balde[], vivoEm: (item: T, instante: Date) => boolean): number[] {
  return baldes.map((b) => itens.reduce((n, item) => (vivoEm(item, b.fim) ? n + 1 : n), 0));
}

/** Variação contra o período anterior: percentual quando há base, absoluta quando a base é zero. */
export function variacao(atual: number, anterior: number | null | undefined): { texto: string; direcao: "alta" | "baixa" | "neutra" } | null {
  if (anterior === null || anterior === undefined || !Number.isFinite(anterior) || !Number.isFinite(atual)) return null;
  const delta = atual - anterior;
  if (delta === 0) return { texto: "0%", direcao: "neutra" };
  const direcao = delta > 0 ? "alta" : "baixa";
  if (anterior === 0) return { texto: `${delta > 0 ? "+" : "−"}${Math.abs(delta).toLocaleString("pt-BR")}`, direcao };
  const pct = (delta / Math.abs(anterior)) * 100;
  const casas = Math.abs(pct) < 10 ? 1 : 0;
  return { texto: `${pct > 0 ? "+" : "−"}${Math.abs(pct).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`, direcao };
}
