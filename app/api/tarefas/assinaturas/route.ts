import { after } from "next/server";
import { clienteAbacatePay } from "@/lib/abacatepay/fabrica";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { conciliar, respostaMetodoNaoPermitido, tratarTarefaAssinaturas } from "@/modulos/assinaturas/conciliar";

// POST /api/tarefas/assinaturas · chamado pelo pg_cron (pg_net) de hora em hora (job
// recria-assinaturas `0 * * * *`, agendado pela 0007_tarefas_cron da frente 10) com
// Authorization: Bearer <TAREFAS_SEGREDO>. Responde 202 na hora e concilia depois (after()):
// atrasa quem passou de proxima_cobranca_em + 3 dias, encerra os NEXT_CYCLE vencidos e
// pergunta à AbacatePay pelas pendentes com checkout (lote de 50). Fora do proxy.
// 503 sem o segredo (< 16 caracteres) · 401 segredo errado · 405 em GET.

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return tratarTarefaAssinaturas(request, {
    agendar: (tarefa) => after(tarefa),
    executar: () => conciliar({ admin: criarClienteAdmin(), abacatepay: clienteAbacatePay()?.cliente ?? null }),
  });
}

export function GET() {
  return respostaMetodoNaoPermitido();
}
