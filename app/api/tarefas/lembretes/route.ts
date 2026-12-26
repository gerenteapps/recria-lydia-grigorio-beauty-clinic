import { timingSafeEqual } from "node:crypto";
import { after, NextResponse } from "next/server";
import { enviarLembretes } from "@/lib/agenda/lembretes";

// POST /api/tarefas/lembretes · chamado pelo pg_cron (pg_net) a cada 5 minutos
// (job recria-lembretes, 0007_tarefas_cron) com Authorization: Bearer <TAREFAS_SEGREDO>.
// Responde 202 na hora e cria os lembretes depois da resposta (after()). Fora do proxy.
// 503 sem o segredo configurado (< 16 caracteres) · 401 segredo errado · 405 em GET.

export const dynamic = "force-dynamic";

function tokenBearer(valor: string | null): string | null {
  if (!valor) return null;
  const m = /^Bearer\s+(.+)$/i.exec(valor.trim());
  return (m?.[1] ?? valor).trim() || null;
}

/** Compara segredos sem vazar tamanho nem conteúdo pelo tempo de resposta. */
function segredoIgual(recebido: string | null, esperado: string): boolean {
  if (!recebido) return false;
  const a = Buffer.from(recebido, "utf8");
  const b = Buffer.from(esperado, "utf8");
  if (a.length !== b.length) {
    timingSafeEqual(a, a);
    return false;
  }
  return timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const segredo = process.env.TAREFAS_SEGREDO?.trim();
  if (!segredo || segredo.length < 16) return NextResponse.json({ ok: false, erro: "TAREFAS_SEGREDO não configurado" }, { status: 503 });
  if (!segredoIgual(tokenBearer(request.headers.get("authorization")), segredo)) return NextResponse.json({ ok: false, erro: "não autenticado" }, { status: 401 });
  after(async () => {
    try {
      const r = await enviarLembretes();
      if (r.reivindicados || r.erros.length) console.info("[lembretes]", JSON.stringify(r));
    } catch (e) {
      console.error("[lembretes] falhou:", e instanceof Error ? e.message : e);
    }
  });
  return NextResponse.json({ ok: true, agendado: true }, { status: 202 });
}

export function GET() {
  return NextResponse.json({ ok: false, erro: "use POST" }, { status: 405, headers: { Allow: "POST" } });
}
