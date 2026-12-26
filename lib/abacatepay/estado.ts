// Estado da integração com a AbacatePay a partir das variáveis de ambiente: só o prefixo
// da chave (abc_dev_ / abc_prod_), nunca o valor. Configurações › Pagamentos (frente 8) lê daqui.

export type Env = Record<string, string | undefined>;

const EXEMPLO = /^(COLE|TROQUE|SEU-|SUA-|exemplo|abc_dev_xxx|abc_prod_xxx)/i;

/** Variável preenchida de verdade (não vazia e não o valor do .env.example). */
export function variavel(nome: string, env: Env = process.env): string | null {
  const v = env[nome]?.trim();
  if (!v || EXEMPLO.test(v)) return null;
  return v;
}

export interface EstadoDaIntegracao {
  /** ausente · teste (abc_dev_) · producao (abc_prod_ ou prefixo desconhecido, por cautela). */
  chave: "ausente" | "teste" | "producao";
  /** ABACATEPAY_WEBHOOK_SEGREDO com ≥ 16 caracteres. */
  webhook: boolean;
  /** ensaio = sem rede: checkout falso em /assinaturas/ensaio/[bill]. */
  modo: "ensaio" | "real";
  /** ABACATEPAY_CHAVE_PUBLICA presente: o webhook também confere o HMAC. */
  assinaturaHmac: boolean;
  /** Os 8 primeiros caracteres da chave, para a tela mostrar qual conta está ligada. */
  prefixo: string | null;
}

export function modoDeEnsaio(env: Env = process.env): boolean {
  return (env.ABACATEPAY_MODO ?? "").trim().toLowerCase() === "ensaio";
}

export function estadoDaIntegracao(env: Env = process.env): EstadoDaIntegracao {
  const chave = variavel("ABACATEPAY_API_KEY", env);
  const segredo = variavel("ABACATEPAY_WEBHOOK_SEGREDO", env);
  const tipoDaChave: EstadoDaIntegracao["chave"] = !chave ? "ausente" : chave.startsWith("abc_dev_") ? "teste" : "producao";
  return {
    chave: tipoDaChave,
    webhook: !!segredo && segredo.length >= 16,
    modo: modoDeEnsaio(env) ? "ensaio" : "real",
    assinaturaHmac: !!variavel("ABACATEPAY_CHAVE_PUBLICA", env),
    prefixo: chave ? chave.slice(0, 8) : null,
  };
}

/** Frase curta para a tela (sem o valor da chave). */
export function descreverEstado(estado: EstadoDaIntegracao): string {
  if (estado.modo === "ensaio") return "Modo de ensaio: nenhuma cobrança real; o checkout é simulado aqui mesmo.";
  if (estado.chave === "ausente") return "Sem chave da AbacatePay. Cole a chave v2 em ABACATEPAY_API_KEY para cobrar de verdade.";
  if (estado.chave === "teste") return "Chave de teste (abc_dev_): os pagamentos são simulados pela AbacatePay.";
  return estado.webhook ? "Produção: chave e webhook configurados." : "Produção: falta o segredo do webhook (ABACATEPAY_WEBHOOK_SEGREDO).";
}
