import { timingSafeEqual } from "node:crypto";

// Comparação do Bearer das rotas de máquina (/api/tarefas/*) em tempo constante.
// Fica aqui para o módulo não depender de lib/seguranca (frente 8) durante a onda 1;
// o integrador pode trocar por lib/seguranca/segredo.ts quando ele existir.

/** Compara segredos sem vazar o tamanho nem o conteúdo pelo tempo de resposta. */
export function segredoIgual(recebido: string | null | undefined, esperado: string | null | undefined): boolean {
  if (!recebido || !esperado) return false;
  const a = Buffer.from(recebido, "utf8");
  const b = Buffer.from(esperado, "utf8");
  if (a.length !== b.length) {
    timingSafeEqual(a, a);
    return false;
  }
  return timingSafeEqual(a, b);
}

/** "Bearer abc" → "abc"; outro formato ou vazio → null. */
export function tokenBearer(valor: string | null): string | null {
  if (!valor) return null;
  const m = /^Bearer\s+(.+)$/i.exec(valor.trim());
  const token = m?.[1]?.trim();
  return token || null;
}

/** TAREFAS_SEGREDO configurado de verdade (≥ 16 caracteres e não o valor de exemplo). */
export function segredoDasTarefas(): string | null {
  const v = process.env.TAREFAS_SEGREDO?.trim();
  if (!v || v.length < 16 || /^(COLE|TROQUE|SEU-|exemplo)/i.test(v)) return null;
  return v;
}
