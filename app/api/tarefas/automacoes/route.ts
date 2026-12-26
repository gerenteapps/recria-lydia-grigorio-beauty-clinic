import { after, NextResponse } from "next/server";
import { segredoDasTarefas, segredoIgual, tokenBearer } from "@/lib/automacoes/segredo";

// POST /api/tarefas/automacoes · chamado pelo pg_cron (pg_net) a cada minuto, só quando há
// trabalho na fila (job recria-automacoes, 0007_tarefas_cron), com
// Authorization: Bearer <TAREFAS_SEGREDO>. Responde 202 na hora e roda o motor depois da
// resposta (after()): eventos → execuções vencidas, com orçamento de 45 s. Fora do proxy.
// 503 sem o segredo configurado (< 16 caracteres) · 401 segredo errado · 405 em GET.

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const segredo = segredoDasTarefas();
  if (!segredo) return NextResponse.json({ ok: false, erro: "TAREFAS_SEGREDO não configurado" }, { status: 503 });
  if (!segredoIgual(tokenBearer(request.headers.get("authorization")), segredo)) return NextResponse.json({ ok: false, erro: "não autenticado" }, { status: 401 });
  after(async () => {
    try {
      const { moduloLigado } = await import("@/lib/recria/config");
      if (!moduloLigado("automacoes")) return;
      const { motorPadrao } = await import("@/lib/automacoes/motor");
      const motor = await motorPadrao();
      const r = await motor.rodar({ motivo: "pg_cron" });
      if (r.eventos || r.execucoes || r.parados || r.pausadas) console.info("[automacoes]", JSON.stringify(r));
    } catch (e) {
      console.error("[automacoes] rodada do pg_cron falhou:", e instanceof Error ? e.message : e);
    }
  });
  return NextResponse.json({ ok: true, agendado: true }, { status: 202 });
}

export function GET() {
  return NextResponse.json({ ok: false, erro: "use POST" }, { status: 405, headers: { Allow: "POST" } });
}
