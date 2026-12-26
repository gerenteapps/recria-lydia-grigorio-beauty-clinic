import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Peças de segurança compartilhadas: variável de ambiente "de verdade", comparação de
// segredo em tempo constante, HMAC/sha256, token do Authorization e leitura tolerante de JSON.

const EXEMPLO = /^(COLE|TROQUE|SEU-|exemplo)/i;

/** Variável de ambiente preenchida de verdade (não vazia e não o valor do .env.example). */
export function variavel(nome: string): string | null {
  const v = process.env[nome]?.trim();
  if (!v || EXEMPLO.test(v)) return null;
  return v;
}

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

export function hmacHex(segredo: string, corpo: string): string {
  return createHmac("sha256", segredo).update(corpo, "utf8").digest("hex");
}

export function sha256Hex(texto: string): string {
  return createHash("sha256").update(texto, "utf8").digest("hex");
}

/** Token aleatório seguro para links (convite): 32 bytes em base64url. */
export function tokenAleatorio(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** "Bearer abc" → "abc"; outros formatos → o valor inteiro. */
export function tokenDoAuthorization(valor: string | null): string | null {
  if (!valor) return null;
  const m = /^Bearer\s+(.+)$/i.exec(valor.trim());
  return (m ? m[1] : valor)?.trim() || null;
}

// --- leitura tolerante ----------------------------------------------------------------

export type Objeto = Record<string, unknown>;

export function obj(v: unknown): Objeto {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Objeto) : {};
}

export function lista(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

export function str(v: unknown, max = 200): string | null {
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (typeof v !== "string") return null;
  const t = v.trim().replace(/\s+/g, " ");
  return t ? t.slice(0, max) : null;
}

export function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim()) {
    const n = Number(v.replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function emailLimpo(v: unknown): string | null {
  const e = typeof v === "string" ? v.trim().toLowerCase() : "";
  return EMAIL.test(e) && e.length <= 254 ? e : null;
}

export function dataIso(v: unknown): string | null {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Lê um JSON sem lançar. */
export function jsonSeguro(texto: string): unknown | undefined {
  try {
    return JSON.parse(texto);
  } catch {
    return undefined;
  }
}
