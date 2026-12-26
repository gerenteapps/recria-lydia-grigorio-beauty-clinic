import type { SupabaseClient } from "@supabase/supabase-js";
import type { ClienteAbacatePay } from "@/lib/abacatepay/cliente";
import { segredoIgual } from "@/lib/abacatepay/assinatura";
import type { Env } from "@/lib/abacatepay/estado";

// Tarefa horária (pg_cron recria-assinaturas → POST /api/tarefas/assinaturas):
//   1. conciliar_assinaturas(3): atrasa quem passou de proxima_cobranca_em + 3 dias e
//      encerra as canceladas no fim do ciclo (NEXT_CYCLE) já vencidas;
//   2. para as pendentes com checkout (até 50), pergunta à AbacatePay se a subs_ nasceu
//      (GET /subscriptions/list?checkoutId=bill_…): ACTIVE → ativar; CANCELLED → cancelar.
//   O webhook é o caminho principal; isto é a rede de segurança para webhook perdido.

type Admin = Pick<SupabaseClient, "rpc" | "from">;

export interface DepsDaConciliacao {
  admin: Admin;
  /** null = sem chave (só a parte do banco roda). */
  abacatepay: ClienteAbacatePay | null;
  carenciaDias?: number;
  lote?: number;
  log?: Pick<Console, "info" | "warn" | "error">;
}

export interface ResumoDaConciliacao {
  atrasadas: number;
  encerradas: number;
  pendentes_consultadas: number;
  ativadas: number;
  canceladas: number;
  erros: string[];
}

export async function conciliar(deps: DepsDaConciliacao): Promise<ResumoDaConciliacao> {
  const log = deps.log ?? console;
  const resumo: ResumoDaConciliacao = { atrasadas: 0, encerradas: 0, pendentes_consultadas: 0, ativadas: 0, canceladas: 0, erros: [] };

  const { data, error } = await deps.admin.rpc("conciliar_assinaturas", { p_carencia_dias: deps.carenciaDias ?? 3 });
  if (error) {
    resumo.erros.push(`conciliar_assinaturas: ${error.message}`);
  } else {
    const r = (data ?? {}) as { atrasadas?: number; encerradas?: number };
    resumo.atrasadas = Number(r.atrasadas) || 0;
    resumo.encerradas = Number(r.encerradas) || 0;
  }

  if (deps.abacatepay) {
    const { data: pendentes, error: erroPendentes } = await deps.admin
      .from("assinatura")
      .select("id, abacatepay_checkout_id")
      .eq("status", "pendente")
      .not("abacatepay_checkout_id", "is", null)
      .order("criado_em", { ascending: true })
      .limit(deps.lote ?? 50);
    if (erroPendentes) {
      resumo.erros.push(`pendentes: ${erroPendentes.message}`);
    } else {
      for (const p of (pendentes ?? []) as { id: string; abacatepay_checkout_id: string }[]) {
        resumo.pendentes_consultadas += 1;
        const lista = await deps.abacatepay.subscriptions.list({ checkoutId: p.abacatepay_checkout_id, limit: 10 });
        if (!lista.success) {
          resumo.erros.push(`${p.abacatepay_checkout_id}: ${lista.error}`);
          if (lista.codigo === "nao_autorizado" || lista.codigo === "versao_da_chave" || lista.codigo === "limite") break;
          continue;
        }
        const ativa = lista.data.find((s) => s.status === "ACTIVE");
        const cancelada = lista.data.find((s) => s.status === "CANCELLED");
        if (ativa) {
          const { error: e } = await deps.admin.rpc("ativar_assinatura", { p_assinatura_id: p.id, p_abacatepay_assinatura_id: ativa.id, p_frequencia: ativa.frequency ?? null });
          if (e) resumo.erros.push(`ativar ${p.id}: ${e.message}`);
          else resumo.ativadas += 1;
        } else if (cancelada && lista.data.every((s) => s.status === "CANCELLED")) {
          const { error: e } = await deps.admin.rpc("cancelar_assinatura", { p_assinatura_id: p.id, p_policy: "NOW", p_motivo: cancelada.cancelledDueTo ?? "cancelada na AbacatePay" });
          if (e) resumo.erros.push(`cancelar ${p.id}: ${e.message}`);
          else resumo.canceladas += 1;
        }
      }
    }
  }

  log.info(`[tarefas/assinaturas] atrasadas=${resumo.atrasadas} encerradas=${resumo.encerradas} pendentes=${resumo.pendentes_consultadas} ativadas=${resumo.ativadas} canceladas=${resumo.canceladas} erros=${resumo.erros.length}`);
  return resumo;
}

// ----- rota de máquina ------------------------------------------------------------------

export interface DepsDaTarefa {
  env?: Env;
  /** `after()` do Next; sem ele a tarefa roda em segundo plano na própria promessa. */
  agendar?(tarefa: () => Promise<unknown>): void;
  executar(): Promise<unknown>;
  log?: Pick<Console, "info" | "warn" | "error">;
}

/** "Bearer abc" → "abc"; outros formatos → o valor inteiro. */
export function tokenBearer(valor: string | null): string | null {
  if (!valor) return null;
  const m = /^Bearer\s+(.+)$/i.exec(valor.trim());
  return (m ? m[1] : valor)?.trim() || null;
}

/** POST com Authorization: Bearer <TAREFAS_SEGREDO> → 503 sem env (< 16) · 401 inválido · 202 { ok, agendado }. */
export async function tratarTarefaAssinaturas(request: Request, deps: DepsDaTarefa): Promise<Response> {
  const env = deps.env ?? process.env;
  const log = deps.log ?? console;
  const segredo = env.TAREFAS_SEGREDO?.trim();
  if (!segredo || segredo.length < 16) return Response.json({ ok: false, erro: "TAREFAS_SEGREDO não configurado" }, { status: 503 });
  if (!segredoIgual(tokenBearer(request.headers.get("authorization")), segredo)) return Response.json({ ok: false, erro: "não autenticado" }, { status: 401 });
  const tarefa = () => deps.executar().catch((erro) => log.error(`[tarefas/assinaturas] falhou: ${erro instanceof Error ? erro.message : String(erro)}`));
  if (deps.agendar) deps.agendar(tarefa);
  else void tarefa();
  return Response.json({ ok: true, agendado: true }, { status: 202 });
}

export function respostaMetodoNaoPermitido(): Response {
  return Response.json({ ok: false, erro: "use POST" }, { status: 405, headers: { Allow: "POST" } });
}
