// Só em desenvolvimento: com AUTOMACOES_VARREDURA_MS (≥ 5000), o próprio processo roda o
// motor das automações de tempo em tempo, no lugar do pg_cron (que chama
// POST /api/tarefas/automacoes a cada minuto em produção). Vazio ou < 5000 = não faz nada.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV === "production") return;
  const ms = Number(process.env.AUTOMACOES_VARREDURA_MS ?? 0);
  if (!Number.isFinite(ms) || ms < 5_000) return;
  const { rodarSePossivel } = await import("@/lib/automacoes/motor");
  const temporizador = setInterval(() => void rodarSePossivel("varredura"), ms);
  temporizador.unref?.();
  console.info(`[automacoes] varredura do motor a cada ${ms} ms (AUTOMACOES_VARREDURA_MS)`);
}
