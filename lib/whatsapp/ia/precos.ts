// Preço dos modelos da IA do WhatsApp em US$ por milhão de tokens: a mesma tabela do Studio da Recr.ia
// (apps/studio/lib/creditos/precos.ts). O custo é da chave da Anthropic do criador; aqui só para os
// tetos por turno e por dia (ia_config) e para mostrar o gasto.

export type ModeloDaIa = "claude-sonnet-5-5" | "claude-haiku-5-5";

const PRECOS: Record<ModeloDaIa, { entrada: number; saida: number; cache_escrita: number; cache_leitura: number }> = {
  "claude-sonnet-5-5": { entrada: 2, saida: 10, cache_escrita: 2.5, cache_leitura: 0.1 },
  "claude-haiku-5-5": { entrada: 0.1, saida: 0.5, cache_escrita: 0.125, cache_leitura: 0.01 },
};

export interface UsoDaIa {
  entrada: number;
  saida: number;
  cacheEscrita: number;
  cacheLeitura: number;
}

export const usoZero = (): UsoDaIa => ({ entrada: 0, saida: 0, cacheEscrita: 0, cacheLeitura: 0 });

export function somarUso(a: UsoDaIa, u: { input_tokens?: number | null; output_tokens?: number | null; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null }): UsoDaIa {
  return {
    entrada: a.entrada + (u.input_tokens ?? 0),
    saida: a.saida + (u.output_tokens ?? 0),
    cacheEscrita: a.cacheEscrita + (u.cache_creation_input_tokens ?? 0),
    cacheLeitura: a.cacheLeitura + (u.cache_read_input_tokens ?? 0),
  };
}

export function custoEmDolar(uso: UsoDaIa, modelo: ModeloDaIa): number {
  const p = PRECOS[modelo] ?? PRECOS["claude-sonnet-5-5"];
  return (uso.entrada * p.entrada + uso.saida * p.saida + uso.cacheEscrita * p.cache_escrita + uso.cacheLeitura * p.cache_leitura) / 1_000_000;
}

export function ehModeloDaIa(v: unknown): v is ModeloDaIa {
  return v === "claude-sonnet-5-5" || v === "claude-haiku-5-5";
}
