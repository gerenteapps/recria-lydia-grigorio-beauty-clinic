import { createHmac, timingSafeEqual } from "node:crypto";

// Assinatura dos webhooks de saída das automações, no estilo do Stripe:
//   X-Recria-Assinatura: t=<unix em segundos>,v1=<HMAC-SHA256(segredo, `${t}.${corpo}`) em hex>
// Quem recebe recalcula com o segredo (AUTOMACOES_WEBHOOK_SEGREDO) e recusa se t estiver
// longe demais (replay). (Cópia adaptada de _referencia/webhooks/assinar.ts.)

export function assinarCorpo(segredo: string, corpo: string, t: number = Math.floor(Date.now() / 1000)): string {
  const v1 = createHmac("sha256", segredo).update(`${t}.${corpo}`, "utf8").digest("hex");
  return `t=${t},v1=${v1}`;
}

export function verificarAssinatura(segredo: string, corpo: string, cabecalho: string | null | undefined, toleranciaSeg = 300, agora: number = Math.floor(Date.now() / 1000)): boolean {
  if (!cabecalho) return false;
  const partes = Object.fromEntries(
    cabecalho
      .split(",")
      .map((p) => p.trim().split("="))
      .filter((kv) => kv.length === 2) as [string, string][],
  );
  const t = Number(partes.t);
  if (!Number.isInteger(t) || !partes.v1 || !/^[0-9a-f]{64}$/i.test(partes.v1)) return false;
  if (Math.abs(agora - t) > toleranciaSeg) return false;
  const esperado = Buffer.from(createHmac("sha256", segredo).update(`${t}.${corpo}`, "utf8").digest("hex"), "hex");
  const recebido = Buffer.from(partes.v1.toLowerCase(), "hex");
  return esperado.length === recebido.length && timingSafeEqual(esperado, recebido);
}
