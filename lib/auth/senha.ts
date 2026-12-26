// Regras da senha (as mesmas do Auth do Supabase: mínimo 8, sem caracteres obrigatórios)
// mais as nossas: não só espaços, não igual ao e-mail, não das mais comuns. Puro.

export const SENHA_MIN = 8;
/** Limite do bcrypt: o GoTrue recusa senhas acima de 72 bytes. */
export const SENHA_MAX_BYTES = 72;

export type ProblemaDeSenha = "curta" | "longa" | "espacos" | "igual_email" | "comum";

export const MENSAGEM_DO_PROBLEMA: Record<ProblemaDeSenha, string> = {
  curta: `Use pelo menos ${SENHA_MIN} caracteres.`,
  longa: `Senha longa demais (limite de ${SENHA_MAX_BYTES} bytes).`,
  espacos: "A senha não pode ser só espaços.",
  igual_email: "A senha não pode ser o seu e-mail.",
  comum: "Essa senha é muito comum; escolha outra.",
};

const COMUNS = new Set(["12345678", "123456789", "1234567890", "password", "password1", "senha123", "senha1234", "qwertyui", "qwerty123", "11111111", "00000000", "abcd1234", "recria12", "mudar123"]);

export function validarSenha(senha: string, email?: string | null): ProblemaDeSenha | null {
  if (!senha.trim()) return "espacos";
  if (senha.length < SENHA_MIN) return "curta";
  if (new TextEncoder().encode(senha).length > SENHA_MAX_BYTES) return "longa";
  const baixa = senha.toLowerCase();
  if (email) {
    const e = email.trim().toLowerCase();
    if (baixa === e || baixa === e.split("@")[0]) return "igual_email";
  }
  if (COMUNS.has(baixa)) return "comum";
  return null;
}
