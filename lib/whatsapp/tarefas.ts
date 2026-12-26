import type { SupabaseClient } from "@supabase/supabase-js";
import { rodarFilaDaIa } from "./ia/fila";
import type { DependenciasDaIa } from "./ia/turno";
import { enviarLembretesDoWhatsapp } from "./lembretes";
import { guardarMidiasPendentes } from "./midia";
import { conferirNumero } from "./saude";
import type { ClienteUazapi } from "./uazapi";

// O que /api/tarefas/whatsapp faz a cada minuto (pg_cron recria-whatsapp, 0010, só com trabalho):
// lembretes vencidos, a fila da IA, as mídias pendentes e, a cada 5 min, a conferência do número.

export interface ResumoDasTarefas {
  lembretes: { enviados: number; pulados: number; falhas: number; esperando: number };
  turnosDaIa: number;
  midias: number;
  saude: string | null;
}

export async function rodarTarefasDoWhatsapp(admin: SupabaseClient, whatsapp: ClienteUazapi, ia: DependenciasDaIa | null, orcamentoMs = 240_000): Promise<ResumoDasTarefas> {
  const inicio = Date.now();
  const resumo: ResumoDasTarefas = { lembretes: { enviados: 0, pulados: 0, falhas: 0, esperando: 0 }, turnosDaIa: 0, midias: 0, saude: null };
  const { data: canal } = await admin.from("whatsapp_canal").select("estado, saude_conferida_em").limit(1).maybeSingle();
  const c = canal as { estado: string; saude_conferida_em: string | null } | null;
  if (c && c.estado !== "desconectado" && (!c.saude_conferida_em || Date.now() - new Date(c.saude_conferida_em).getTime() > 5 * 60_000)) {
    resumo.saude = (await conferirNumero(admin, whatsapp)).estado;
  }
  resumo.lembretes = await enviarLembretesDoWhatsapp(admin, whatsapp);
  resumo.midias = await guardarMidiasPendentes(admin, whatsapp);
  if (ia) resumo.turnosDaIa = await rodarFilaDaIa(ia, Math.max(30_000, orcamentoMs - (Date.now() - inicio)));
  return resumo;
}
