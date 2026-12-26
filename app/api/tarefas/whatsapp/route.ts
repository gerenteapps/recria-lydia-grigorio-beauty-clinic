import { after, NextResponse } from "next/server";
import { segredoDasTarefas, segredoIgual, tokenBearer } from "@/lib/automacoes/segredo";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { clienteDoWhatsapp, dependenciasDaIa } from "@/lib/whatsapp/servidor";
import { rodarTarefasDoWhatsapp } from "@/lib/whatsapp/tarefas";

// POST /api/tarefas/whatsapp · chamado pelo pg_cron (job recria-whatsapp, 0010) a cada minuto, só
// quando há trabalho, com Authorization: Bearer <TAREFAS_SEGREDO>. Responde 202 na hora e roda
// depois (after()): lembretes, fila da IA, mídias pendentes e a conferência do número.
// 503 sem o segredo ou sem o WhatsApp configurado · 401 segredo errado · 405 em GET.

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: Request) {
  const segredo = segredoDasTarefas();
  if (!segredo) return NextResponse.json({ ok: false, erro: "TAREFAS_SEGREDO não configurado" }, { status: 503 });
  if (!segredoIgual(tokenBearer(request.headers.get("authorization")), segredo)) return NextResponse.json({ ok: false, erro: "não autenticado" }, { status: 401 });
  const whatsapp = clienteDoWhatsapp();
  if (!whatsapp) return NextResponse.json({ ok: false, erro: "WhatsApp não configurado (UAZAPI_URL, UAZAPI_INSTANCIA_TOKEN)" }, { status: 503 });
  after(async () => {
    try {
      const admin = criarClienteAdmin();
      const r = await rodarTarefasDoWhatsapp(admin, whatsapp, dependenciasDaIa(admin, whatsapp));
      if (r.lembretes.enviados || r.lembretes.falhas || r.turnosDaIa || r.midias || r.saude) console.info("[whatsapp:tarefas]", JSON.stringify(r));
    } catch (e) {
      console.error("[whatsapp:tarefas] falhou:", e instanceof Error ? e.message : e);
    }
  });
  return NextResponse.json({ ok: true, agendado: true }, { status: 202 });
}

export function GET() {
  return NextResponse.json({ ok: false, erro: "use POST" }, { status: 405, headers: { Allow: "POST" } });
}
