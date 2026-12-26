// Automações: as regras da fila e das retentativas (números do brief 10).

export const REGRAS = {
  /** 3 automações em cadeia (A move → B move → C move → a 4ª é descartada). */
  profundidadeMaxima: 3,
  limitePorLeadPorHora: 20,
  /** Evento com mais de 6 h na fila vira "atrasado". */
  eventoVelhoMs: 6 * 3600_000,
  /** Passo para fora (webhook) com mais de 2 h de atraso é pulado. */
  externoAtrasadoMs: 2 * 3600_000,
  /** Orçamento de uma execução (passos em sequência) e de uma rodada inteira. */
  orcamentoDaExecucaoMs: 30_000,
  orcamentoDaRodadaMs: 45_000,
  /** Evento que falhou volta à fila com estas esperas; na 5ª tentativa vira erro. */
  esperasDoEvento: [10_000, 30_000, 120_000, 600_000],
  tentativasDoEvento: 5,
  /** Lote de cada rodada. */
  eventosPorRodada: 50,
  execucoesPorRodada: 20,
  paradosPorRodada: 500,
  emParalelo: 5,
  /** Disjuntor: 10+ falhas com 50%+ de falha na última hora pausam a automação. */
  falhasParaPausar: 10,
  taxaDeFalhaParaPausar: 0.5,
  cadeiasParaPausar: 20,
};

/** Quanto esperar antes de devolver o evento à fila (`tentativas` já feitas), ou null quando acabou. */
export function esperaDoEvento(tentativas: number): number | null {
  if (tentativas >= REGRAS.tentativasDoEvento) return null;
  const lista = REGRAS.esperasDoEvento;
  return lista[Math.min(Math.max(tentativas, 1) - 1, lista.length - 1)] ?? null;
}

/** Quanto esperar antes da próxima tentativa de um passo (`feitas` = tentativas já feitas), ou null quando acabou. */
export function esperaDaTentativa<P>(acao: { esperas: number[]; maxTentativas: (passo: P) => number }, passo: P, feitas: number): number | null {
  if (feitas >= acao.maxTentativas(passo)) return null;
  const lista = acao.esperas;
  if (lista.length === 0) return null;
  return lista[Math.min(Math.max(feitas, 1) - 1, lista.length - 1)] ?? null;
}

export function eventoAtrasado(ocorridoEm: string, agora: Date): boolean {
  const t = Date.parse(ocorridoEm);
  return Number.isFinite(t) && agora.getTime() - t > REGRAS.eventoVelhoMs;
}

/** Lotes de `tamanho` para rodar em paralelo. */
export function emLotes<T>(lista: T[], tamanho: number): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < lista.length; i += tamanho) lotes.push(lista.slice(i, i + tamanho));
  return lotes;
}
