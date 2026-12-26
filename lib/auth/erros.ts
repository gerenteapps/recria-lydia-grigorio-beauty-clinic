// Erros do Auth do Supabase (GoTrue) → texto em português, neutro quando precisa ser
// (nunca dizer se o e-mail existe). Puro, para o teste.

export interface ErroDoAuth {
  code?: string;
  status?: number;
  message?: string;
}

export const TEXTOS = {
  credenciais: "E-mail ou senha incorretos. Se você ainda não criou uma senha, entre pelo link de acesso.",
  limite: "Muitos pedidos em pouco tempo. Aguarde um minuto e tente de novo.",
  email: "Digite um e-mail válido.",
  codigo: "Código inválido ou vencido. Confira os 6 dígitos ou peça um novo.",
  link: "Este link não vale mais. Peça um novo abaixo.",
  navegador: "Abra o link no mesmo navegador em que você pediu o acesso, ou peça um link novo aqui.",
  so_convite: "Este sistema só aceita contas por convite. Peça o link a quem administra.",
  ja_cadastrado: "Já existe uma conta com este e-mail. Entre com o link de acesso ou a senha.",
  sem_cadastro: "Sua conta não está cadastrada neste sistema. Peça um convite a quem administra.",
  desativado: "Sua conta foi desativada. Fale com quem administra o sistema.",
  confirmar: "Confira seu e-mail para confirmar a conta e depois entre por aqui.",
  generico: "Não foi possível concluir. Tente de novo em instantes.",
} as const;

export type TipoDeLimite = "intervalo" | "envio" | "pedidos";

function ehLimite(erro: ErroDoAuth): boolean {
  return erro.status === 429 || /rate limit|too many/i.test(erro.message ?? "") || erro.code === "over_request_rate_limit" || erro.code === "over_email_send_rate_limit";
}

/** Qual limite do Auth recusou o pedido (null se não foi limite). */
export function limiteDoAuth(erro: ErroDoAuth | null | undefined): { tipo: TipoDeLimite; segundos: number | null } | null {
  if (!erro || !ehLimite(erro)) return null;
  const msg = erro.message ?? "";
  if (/security purposes|only request this/i.test(msg)) {
    const n = /(\d+)\s*seconds?/i.exec(msg);
    return { tipo: "intervalo", segundos: n ? Number(n[1]) : null };
  }
  if (erro.code === "over_email_send_rate_limit" || /email rate limit/i.test(msg)) return { tipo: "envio", segundos: null };
  return { tipo: "pedidos", segundos: null };
}

/**
 * O gatilho de entrada recusou (sem convite válido) ou o e-mail já existe. O GoTrue devolve
 * mensagens genéricas: "Database error saving new user" no signUp e "Database error creating new
 * user" no admin.createUser, as duas com o código unexpected_failure.
 */
export function motivoDoCadastro(erro: ErroDoAuth | null | undefined): "so_convite" | "ja_cadastrado" | "limite" | "generico" | null {
  if (!erro) return null;
  const msg = erro.message ?? "";
  if (ehLimite(erro)) return "limite";
  if (/cadastro só por convite|convite inválido|database error (saving|creating) new user|unexpected_failure/i.test(msg) || erro.code === "unexpected_failure") return "so_convite";
  if (/already registered|already been registered|user_already_exists|email_exists/i.test(msg) || erro.code === "user_already_exists" || erro.code === "email_exists") return "ja_cadastrado";
  return "generico";
}

/** "40 segundos", "1 minuto", "12 minutos". */
export function textoDaEspera(segundos: number): string {
  if (segundos < 60) return `${segundos} ${segundos === 1 ? "segundo" : "segundos"}`;
  const minutos = Math.ceil(segundos / 60);
  return `${minutos} ${minutos === 1 ? "minuto" : "minutos"}`;
}

export function segundosDaUrl(valor: string | undefined): number | null {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 3600) : null;
}
