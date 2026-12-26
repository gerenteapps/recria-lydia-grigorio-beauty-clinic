// Automações: o erro de um passo.
// `codigo` é uma chave de FALHAS (definicao.ts), o texto que a pessoa vê.
// `transitorio` diz se vale tentar de novo (rede, 5xx); quem decide é o motor,
// pela regra de cada tipo de passo. `pular` marca o que não é falha: o passo
// não se aplica a este lead e a automação segue. `detalhe` é técnico.

import { FALHAS, mensagemDaFalha } from "./definicao";

export class ErroDeAcao extends Error {
  codigo: string | null;
  transitorio: boolean;
  pular: boolean;
  detalhe: string | null;

  constructor(codigo: string | null, { transitorio = false, detalhe = null, pular = false, mensagem = null }: { transitorio?: boolean; detalhe?: string | null; pular?: boolean; mensagem?: string | null } = {}) {
    super(mensagem ?? mensagemDaFalha(codigo));
    this.name = "ErroDeAcao";
    this.codigo = codigo;
    this.transitorio = transitorio;
    this.pular = pular;
    this.detalhe = detalhe ? String(detalhe).slice(0, 2000) : null;
  }
}

/** Qualquer erro vira ErroDeAcao: o inesperado é interno e transitório (rede, 5xx). */
export function comoErroDeAcao(e: unknown): ErroDeAcao {
  if (e instanceof ErroDeAcao) return e;
  const o = (e && typeof e === "object" ? e : {}) as { status?: number; code?: string; message?: string; details?: string; hint?: string };
  const status = o.status ?? null;
  const transitorio = !status || status >= 500 || status === 429 || status === 408;
  return new ErroDeAcao("ERRO_INTERNO", {
    transitorio,
    detalhe: [o.message, o.code, o.details, o.hint].filter(Boolean).join(" · ") || (e instanceof Error ? e.message : "erro sem mensagem"),
  });
}

/**
 * Problemas de configuração: a automação está quebrada para todo lead (coluna que
 * sumiu, pessoa inativa, endereço recusado). O motor pausa a automação na hora.
 */
export const FALHAS_DE_CONFIGURACAO = new Set(Object.keys(FALHAS).filter((c) => ["COLUNA_NAO_EXISTE", "FUNIL_NAO_EXISTE", "PESSOA_INATIVA", "WEBHOOK_URL_RECUSADA"].includes(c)));
