import type { DependenciasDaIa } from "./turno";
import { lerConfigDaIa, motivoParaNaoResponder, responderConversa } from "./turno";

// A fila da IA na Vercel (sem processo ligado o tempo todo): a mensagem do lead entra na fila com o
// debounce do banco (ia_enfileirar); o webhook espera até a hora de responder (no after(), dentro dos
// 300 s da função) e roda a fila; o cron de 1 min (/api/tarefas/whatsapp) pega o que sobrar.

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function rodarFilaDaIa(deps: DependenciasDaIa, orcamentoMs = 45_000): Promise<number> {
  const inicio = Date.now();
  let turnos = 0;
  while (Date.now() - inicio < orcamentoMs - 25_000) {
    const { data, error } = await deps.admin.rpc("ia_reivindicar", { p_limite: 3 });
    const pegas = (data ?? []) as { lead_id: string; responder_em: string }[];
    if (error || !pegas.length) break;
    for (const p of pegas) {
      await responderConversa(deps, p.lead_id, p.responder_em);
      turnos++;
    }
  }
  return turnos;
}

/** A mensagem do lead chegou (webhook): põe na fila e, se a IA estiver ligada, responde na hora certa. */
export async function aoChegarMensagemDoLead(deps: DependenciasDaIa, leadId: string, opcoes: { esperaMaxMs?: number } = {}): Promise<void> {
  const config = await lerConfigDaIa(deps.admin);
  if (motivoParaNaoResponder(config, !!deps.anthropic, new Date())) return;
  const { data: quando } = await deps.admin.rpc("ia_enfileirar", { p_lead: leadId });
  if (!quando) return;
  const espera = Math.min(Math.max(new Date(String(quando)).getTime() - Date.now() + 300, 0), opcoes.esperaMaxMs ?? 30_000);
  if (espera > 0) await dormir(espera);
  await rodarFilaDaIa(deps, 240_000);
}
