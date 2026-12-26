import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// Segurança do webhook (https://docs.abacatepay.com/pages/notificacoes/seguranca):
// o secret (header X-Webhook-Secret ou ?webhookSecret=) prova a origem; a assinatura
// X-Webhook-Signature = base64(HMAC-SHA256(corpo bruto, chave pública da AbacatePay))
// prova a integridade. Tudo comparado em tempo constante, sobre o corpo cru.

/** sha256 em hex do corpo cru: vai para abacatepay_evento.hash_corpo e serve de id de último recurso. */
export function hashDoCorpo(corpoCru: string): string {
  return createHash("sha256").update(corpoCru, "utf8").digest("hex");
}

/** Assina como a AbacatePay assina (o ensaio usa para falar com o próprio webhook). */
export function assinarCorpo(corpoCru: string, chavePublica: string): string {
  return createHmac("sha256", chavePublica).update(corpoCru, "utf8").digest("base64");
}

function bytesDaAssinatura(valor: string): Buffer | null {
  const limpo = valor.trim();
  if (!limpo) return null;
  if (/^[0-9a-f]{64}$/i.test(limpo)) return Buffer.from(limpo, "hex");
  if (/^[A-Za-z0-9+/]+={0,2}$/.test(limpo) || /^[A-Za-z0-9_-]+={0,2}$/.test(limpo)) {
    const b = Buffer.from(limpo.replace(/-/g, "+").replace(/_/g, "/"), "base64");
    return b.length === 32 ? b : null;
  }
  return null;
}

/** HMAC do corpo cru bate com o cabeçalho? Aceita base64 (padrão) ou hex. Sem chave pública ou sem cabeçalho → false. */
export function verificarAssinatura(corpoCru: string, cabecalho: string | null | undefined, chavePublica: string | null | undefined): boolean {
  if (!cabecalho || !chavePublica) return false;
  const recebido = bytesDaAssinatura(cabecalho);
  if (!recebido) return false;
  const esperado = createHmac("sha256", chavePublica).update(corpoCru, "utf8").digest();
  return esperado.length === recebido.length && timingSafeEqual(esperado, recebido);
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
