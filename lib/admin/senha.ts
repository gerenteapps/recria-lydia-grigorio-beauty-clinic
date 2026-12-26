import { randomInt } from "node:crypto";
import { validarSenha } from "@/lib/auth/senha";

// A senha temporária que a Administração entrega a um usuário novo (ou numa redefinição) e que a
// publicação entrega ao dono: 12 caracteres legíveis (sem 0/O, 1/l/I), com letras e números, sempre
// válida pelas regras de lib/auth/senha.ts. A pessoa é obrigada a trocar no primeiro acesso.

const LETRAS = "abcdefghjkmnpqrstuvwxyz";
const MAIUSCULAS = "ABCDEFGHJKMNPQRSTUVWXYZ";
const NUMEROS = "23456789";
const TUDO = LETRAS + MAIUSCULAS + NUMEROS;
export const TAMANHO_DA_SENHA_TEMPORARIA = 12;

function sortear(alfabeto: string, aleatorio: (max: number) => number): string {
  return alfabeto[aleatorio(alfabeto.length)]!;
}

/** Gera uma senha temporária legível; `aleatorio(max)` é injetável para os testes. */
export function gerarSenhaTemporaria(aleatorio: (max: number) => number = (max) => randomInt(max), email?: string | null): string {
  for (let tentativa = 0; tentativa < 20; tentativa++) {
    const partes = [sortear(MAIUSCULAS, aleatorio), sortear(NUMEROS, aleatorio), sortear(LETRAS, aleatorio)];
    while (partes.length < TAMANHO_DA_SENHA_TEMPORARIA) partes.push(sortear(TUDO, aleatorio));
    // embaralha (Fisher-Yates) para a maiúscula e o número não ficarem sempre no começo
    for (let i = partes.length - 1; i > 0; i--) {
      const j = aleatorio(i + 1);
      [partes[i], partes[j]] = [partes[j]!, partes[i]!];
    }
    const senha = partes.join("");
    if (!validarSenha(senha, email)) return senha;
  }
  throw new Error("não consegui gerar uma senha válida");
}
