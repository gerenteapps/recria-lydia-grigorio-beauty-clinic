import { after, NextResponse } from "next/server";
import { tratarWebhookWhatsapp } from "@/lib/whatsapp/receber";
import { dependenciasDoWebhook } from "@/lib/whatsapp/servidor";

// POST /api/webhooks/whatsapp · o webhook da instância na UAZAPI (configurado pela publicação da
// Recr.ia). Fora do proxy (sem sessão): autentica pelo token da instância no corpo. A mensagem é
// gravada antes da resposta; a mídia e a IA rodam depois (after()), dentro do prazo da função.
// A lógica fica em lib/whatsapp/receber.ts; aqui só o after() e as dependências do servidor.

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: Request) {
  return tratarWebhookWhatsapp(request, dependenciasDoWebhook((tarefa) => after(tarefa)));
}

export function GET() {
  return NextResponse.json({ ok: false, erro: "use POST" }, { status: 405, headers: { Allow: "POST" } });
}
