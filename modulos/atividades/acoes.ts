"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { exigirUsuario } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { diaCivilNoFuso, horaDeParede, instanteDe, somarDias } from "@/lib/agenda/fuso";
import { fusoDaEmpresa } from "@/lib/agenda/fuso-da-empresa";
import { prazoHoje } from "@/lib/atividades/agrupar";
import type { LeadResumo } from "@/lib/atividades/tipos";
import { buscarLeads } from "./dal";

// Server Actions das Atividades. A RLS decide o alcance (empresa); as RPCs da 0004
// cuidam de concluir/reabrir/adiar de forma idempotente. Só funções async saem daqui
// ("use server"); constantes e tipos ficam em lib/atividades/tipos.ts.

export type Resultado<T = null> = { ok: true; dados: T } | { ok: false; erro: string };

const UUID = z.uuid();

const EsquemaNova = z.object({
  titulo: z.string().trim().min(1, "Escreva o que precisa ser feito.").max(200, "Título com até 200 letras."),
  descricao: z.string().trim().max(4000).optional(),
  prioridade: z.coerce.number().int().min(1).max(4).optional(),
  /** Atalho ("hoje", "amanha"…) ou um dia "2026-06-10" (às 18:00 no fuso) ou ISO completo. */
  prazo: z.string().trim().max(40).optional(),
  lead_id: UUID.nullable().optional(),
  /** Ausente = quem está criando; nulo = sem dono. */
  responsavel_id: UUID.nullable().optional(),
});
export type NovaAtividade = z.input<typeof EsquemaNova>;

function mensagemDoZod(erro: z.ZodError): string {
  return erro.issues[0]?.message ?? "Confira os campos.";
}

/** Traduz o prazo da tela para um instante (18:00 do dia, no fuso da empresa). */
function resolverPrazo(prazo: string | undefined, agora: Date, fuso: string): Date | null | "invalido" {
  const p = (prazo ?? "hoje").trim();
  if (p === "" || p === "sem_prazo") return null;
  const hoje = diaCivilNoFuso(agora, fuso);
  if (p === "hoje") return prazoHoje(agora, fuso);
  if (p === "amanha") return horaDeParede(somarDias(hoje, 1), "18:00", fuso);
  if (p === "esta_semana") return horaDeParede(somarDias(hoje, Math.max(0, 5 - diaDaSemanaDe(hoje, fuso))), "18:00", fuso); // sexta desta semana (ou hoje)
  if (p === "proxima_semana") return horaDeParede(somarDias(hoje, 8 - diaDaSemanaDe(hoje, fuso)), "18:00", fuso); // segunda que vem
  if (/^\d{4}-\d{2}-\d{2}$/.test(p)) return instanteDe(p, "18:00", fuso) ?? "invalido";
  const d = new Date(p);
  return Number.isFinite(d.getTime()) ? d : "invalido";
}

function diaDaSemanaDe(dia: { ano: number; mes: number; dia: number }, fuso: string): number {
  // segunda = 1 … domingo = 7, pelo meio-dia local
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: fuso, weekday: "short" }).format(horaDeParede(dia, "12:00", fuso)).replace(/Mon|Tue|Wed|Thu|Fri|Sat|Sun/, (w) => String({ Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[w])));
}

export async function criarAtividade(entrada: NovaAtividade): Promise<Resultado<{ id: string }>> {
  const usuario = await exigirUsuario();
  const lido = EsquemaNova.safeParse(entrada);
  if (!lido.success) return { ok: false, erro: mensagemDoZod(lido.error) };
  const dados = lido.data;
  const fuso = await fusoDaEmpresa();
  const prazo = resolverPrazo(dados.prazo, new Date(), fuso);
  if (prazo === "invalido") return { ok: false, erro: "Prazo inválido." };

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("atividade")
    .insert({
      titulo: dados.titulo,
      descricao: dados.descricao || null,
      prioridade: dados.prioridade ?? 3,
      vence_em: prazo ? prazo.toISOString() : null,
      lead_id: dados.lead_id ?? null,
      responsavel_id: dados.responsavel_id === undefined ? usuario.id : dados.responsavel_id,
    })
    .select("id")
    .single();
  if (error) {
    console.error("[atividades] criar:", error.code, error.message);
    return { ok: false, erro: "Não deu para criar a tarefa agora. Tente de novo." };
  }
  revalidarTudo();
  return { ok: true, dados: { id: (data as { id: string }).id } };
}

async function rpc(nome: "concluir_atividade" | "reabrir_atividade" | "adiar_atividade", args: Record<string, unknown>): Promise<Resultado> {
  await exigirUsuario();
  const supabase = await criarClienteServidor();
  const { error } = await supabase.rpc(nome, args);
  if (error) {
    if (error.code === "P0002") return { ok: false, erro: "Tarefa não encontrada ou já encerrada." };
    console.error(`[atividades] ${nome}:`, error.code, error.message);
    return { ok: false, erro: "Não deu para salvar agora. Tente de novo." };
  }
  revalidarTudo();
  return { ok: true, dados: null };
}

export async function concluir(id: string): Promise<Resultado> {
  if (!UUID.safeParse(id).success) return { ok: false, erro: "Pedido inválido." };
  return rpc("concluir_atividade", { p_id: id });
}

export async function reabrir(id: string): Promise<Resultado> {
  if (!UUID.safeParse(id).success) return { ok: false, erro: "Pedido inválido." };
  return rpc("reabrir_atividade", { p_id: id });
}

/** Adia para um atalho ("amanha", "proxima_semana"…), um dia "2026-06-10" ou um ISO. */
export async function adiar(id: string, para: string): Promise<Resultado> {
  if (!UUID.safeParse(id).success) return { ok: false, erro: "Pedido inválido." };
  const fuso = await fusoDaEmpresa();
  const prazo = resolverPrazo(para, new Date(), fuso);
  if (prazo === "invalido" || prazo === null) return { ok: false, erro: "Escolha um novo prazo." };
  return rpc("adiar_atividade", { p_id: id, p_para: prazo.toISOString() });
}

export async function trocarResponsavel(id: string, responsavelId: string | null): Promise<Resultado> {
  await exigirUsuario();
  if (!UUID.safeParse(id).success || (responsavelId !== null && !UUID.safeParse(responsavelId).success)) return { ok: false, erro: "Pedido inválido." };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.from("atividade").update({ responsavel_id: responsavelId }).eq("id", id).select("id");
  if (error) return { ok: false, erro: "Não deu para trocar o responsável agora." };
  if (!data || data.length === 0) return { ok: false, erro: "Tarefa não encontrada." };
  revalidarTudo();
  return { ok: true, dados: null };
}

export async function mudarPrioridade(id: string, prioridade: number): Promise<Resultado> {
  await exigirUsuario();
  if (!UUID.safeParse(id).success || ![1, 2, 3, 4].includes(prioridade)) return { ok: false, erro: "Pedido inválido." };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.from("atividade").update({ prioridade }).eq("id", id).select("id");
  if (error) return { ok: false, erro: "Não deu para mudar a prioridade agora." };
  if (!data || data.length === 0) return { ok: false, erro: "Tarefa não encontrada." };
  revalidarTudo();
  return { ok: true, dados: null };
}

export async function cancelar(id: string): Promise<Resultado> {
  await exigirUsuario();
  if (!UUID.safeParse(id).success) return { ok: false, erro: "Pedido inválido." };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.from("atividade").update({ status: "cancelada" }).eq("id", id).select("id");
  if (error) return { ok: false, erro: "Não deu para cancelar agora." };
  if (!data || data.length === 0) return { ok: false, erro: "Tarefa não encontrada." };
  revalidarTudo();
  return { ok: true, dados: null };
}

/** Busca de leads para o vínculo opcional (até 8). */
export async function buscarLeadsAcao(termo: string): Promise<LeadResumo[]> {
  await exigirUsuario();
  return buscarLeads(String(termo ?? ""), 8);
}

function revalidarTudo() {
  revalidatePath("/atividades");
  revalidatePath("/");
}
