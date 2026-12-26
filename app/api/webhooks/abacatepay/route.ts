import { after, NextResponse } from "next/server";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { processarComSupabase, registrarComSupabase, tratarWebhookAbacatePay } from "@/modulos/assinaturas/webhook";

// POST /api/webhooks/abacatepay?webhookSecret=<ABACATEPAY_WEBHOOK_SEGREDO> · webhook v2 da
// AbacatePay do próprio usuário. Fora do proxy (sem sessão). Respostas:
//   503 sem ABACATEPAY_WEBHOOK_SEGREDO (antes de ler o corpo) ou banco fora
//   413 corpo > 256 KB · 401 segredo/assinatura HMAC · 400 JSON ou formato
//   200 { ok, id, duplicado, situacao } para tudo o que foi registrado (repetido e ignorado também)
// Nunca 410 (a AbacatePay desativa o webhook). Idempotente pelo `id` do evento (log_…).
// Processa depois da resposta (after) ou antes dela com WEBHOOKS_SINCRONO=1.
// A lógica fica em modulos/assinaturas/webhook.ts; aqui só se injeta o Supabase e o after().

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  // O cliente admin nasce só depois do 503/413/401/400 (sem chave secreta → 503 ao registrar)
  let admin: ReturnType<typeof criarClienteAdmin> | null = null;
  const pegarAdmin = () => (admin ??= criarClienteAdmin());
  return tratarWebhookAbacatePay(request, {
    registrar: registrarComSupabase(pegarAdmin),
    processar: processarComSupabase(pegarAdmin),
    agendar: (tarefa) => after(tarefa),
  });
}

export function GET() {
  return NextResponse.json({ ok: false, erro: "use POST" }, { status: 405, headers: { Allow: "POST" } });
}
