import "server-only";
import { cache } from "react";
import type { Kpi } from "@/lib/recria/tipos";
import type { ContextoDoPainel, ItemDeAtencao, ItemDeHoje } from "@/modulos/tipos";
import { criarClienteServidor } from "@/lib/supabase/server";
import { chaveDoDia, diaCivilNoFuso, formatarHora, inicioDoDia, somarDias } from "@/lib/agenda/fuso";
import { fusoDaEmpresa } from "@/lib/agenda/fuso-da-empresa";
import { normalizarRegra, type Intervalo, type RegraAgenda } from "@/lib/agenda/regras";
import { ROTULO_DO_STATUS, STATUS_COMPROMISSO, type Compromisso, type LeadResumo, type Pessoa, type RegraAgendaLinha, type StatusCompromisso } from "@/lib/agenda/tipos";

// Camada de acesso a dados da Agenda. Toda leitura passa pela RLS (cliente do servidor
// com a sessão). Aqui só organizamos consultas; a regra de negócio está em lib/agenda.

export { ROTULO_DO_STATUS, STATUS_COMPROMISSO };
export type { Compromisso, LeadResumo, Pessoa, RegraAgendaLinha, StatusCompromisso };

const COLUNAS_COMPROMISSO =
  "id, empresa_id, lead_id, titulo, inicio_em, fim_em, status, responsavel_id, observacoes, lembrete_enviado_em, forcado, criado_por, criado_em, atualizado_em, lead:lead_id(id, nome, telefone), responsavel:responsavel_id(id, nome)";

/** Compromissos com início em [de, ate), com lead e responsável embutidos. */
export async function listarCompromissos(opcoes: { de: Date; ate: Date; responsavelId?: string | null; incluirCancelados?: boolean }): Promise<Compromisso[]> {
  const supabase = await criarClienteServidor();
  let consulta = supabase
    .from("compromisso")
    .select(COLUNAS_COMPROMISSO)
    .gte("inicio_em", opcoes.de.toISOString())
    .lt("inicio_em", opcoes.ate.toISOString())
    .order("inicio_em", { ascending: true })
    .limit(500);
  if (opcoes.responsavelId) consulta = consulta.eq("responsavel_id", opcoes.responsavelId);
  if (!opcoes.incluirCancelados) consulta = consulta.neq("status", "cancelado");
  const { data, error } = await consulta;
  if (error) throw new Error(`Não deu para ler a agenda: ${error.message}`);
  return (data ?? []) as unknown as Compromisso[];
}

export async function compromissoPorId(id: string): Promise<Compromisso | null> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("compromisso").select(COLUNAS_COMPROMISSO).eq("id", id).maybeSingle();
  return (data as unknown as Compromisso | null) ?? null;
}

/**
 * Horários ocupados (não cancelados) que podem brigar com um compromisso do responsável
 * no intervalo: os dele e os da empresa inteira (responsavel_id nulo). Sem responsável,
 * todos. Mesma leitura do trigger, para a tela recusar cedo com a mensagem amigável.
 */
export async function ocupadosEntre(de: Date, ate: Date, responsavelId: string | null, ignorarId?: string): Promise<Intervalo[]> {
  const supabase = await criarClienteServidor();
  let consulta = supabase
    .from("compromisso")
    .select("id, inicio_em, fim_em, responsavel_id")
    .neq("status", "cancelado")
    .lt("inicio_em", ate.toISOString())
    .gt("fim_em", de.toISOString())
    .limit(500);
  if (responsavelId) consulta = consulta.or(`responsavel_id.eq.${responsavelId},responsavel_id.is.null`);
  const { data } = await consulta;
  return ((data ?? []) as { id: string; inicio_em: string; fim_em: string }[])
    .filter((c) => c.id !== ignorarId)
    .map((c) => ({ inicio: new Date(c.inicio_em), fim: new Date(c.fim_em) }));
}

/** Todas as regras da empresa (a geral primeiro), com o nome do responsável. */
export async function listarRegras(): Promise<RegraAgendaLinha[]> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("regra_agenda")
    .select("id, empresa_id, responsavel_id, dias_semana, hora_inicio, hora_fim, duracao_padrao_min, intervalo_min, aviso_minimo_min, fuso, responsavel:responsavel_id(id, nome)")
    .order("responsavel_id", { ascending: true, nullsFirst: true });
  if (error) throw new Error(`Não deu para ler as regras: ${error.message}`);
  return ((data ?? []) as unknown as RegraAgendaLinha[]).map((r) => ({ ...r, ...normalizarRegra(r) }));
}

/** Regra efetiva para um responsável: a dele, senão a da empresa, senão a padrão. */
export const regraEfetiva = cache(async (responsavelId: string | null): Promise<RegraAgenda> => {
  const regras = await listarRegras();
  const doResponsavel = responsavelId ? regras.find((r) => r.responsavel_id === responsavelId) : undefined;
  const daEmpresa = regras.find((r) => r.responsavel_id === null);
  return normalizarRegra(doResponsavel ?? daEmpresa ?? null);
});

/** Pessoas ativas da empresa, para o campo "Responsável". */
export const listarPessoas = cache(async (): Promise<Pessoa[]> => {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("usuario").select("id, nome, papel, ativo").eq("ativo", true).order("nome", { ascending: true });
  return (data ?? []) as Pessoa[];
});

/** Busca de lead pelo nome ou telefone (até `limite`), só ativos. */
export async function buscarLeads(termo: string, limite = 8): Promise<LeadResumo[]> {
  const t = termo.trim().replace(/[%,()]/g, " ").slice(0, 60);
  if (t.length < 1) return [];
  const supabase = await criarClienteServidor();
  const { data } = await supabase
    .from("lead")
    .select("id, nome, telefone")
    .eq("status", "ativo")
    .or(`nome.ilike.%${t}%,telefone.ilike.%${t}%`)
    .order("atualizado_em", { ascending: false })
    .limit(limite);
  return (data ?? []) as LeadResumo[];
}

/** Compromissos de hoje (fuso da empresa), fora os cancelados — base do KPI e da seção "Hoje". */
const compromissosDeHoje = cache(async (): Promise<{ lista: Compromisso[]; fuso: string; dia: string }> => {
  const fuso = await fusoDaEmpresa();
  const hojeCivil = diaCivilNoFuso(new Date(), fuso);
  const lista = await listarCompromissos({ de: inicioDoDia(hojeCivil, fuso), ate: inicioDoDia(somarDias(hojeCivil, 1), fuso) });
  return { lista, fuso, dia: chaveDoDia(hojeCivil) };
});

/** KPI do Início: "Compromissos de hoje". Engole o próprio erro. */
export async function kpis(): Promise<Kpi[]> {
  try {
    const { lista } = await compromissosDeHoje();
    const pendentes = lista.filter((c) => c.status === "agendado" || c.status === "confirmado").length;
    return [
      {
        id: "agenda.hoje",
        rotulo: "Compromissos de hoje",
        valor: String(lista.length),
        variacao: lista.length && pendentes !== lista.length ? `${pendentes} por acontecer` : undefined,
        href: "/agenda",
      },
    ];
  } catch {
    return [{ id: "agenda.hoje", rotulo: "Compromissos de hoje", valor: "–", href: "/agenda" }];
  }
}

/** "Pede atenção": quem faltou a um compromisso no período (a lista abre em /agenda?faltas=1). */
export async function atencao(ctx: ContextoDoPainel): Promise<ItemDeAtencao[]> {
  try {
    const supabase = await criarClienteServidor();
    const { count, error } = await supabase
      .from("compromisso")
      .select("id", { count: "exact", head: true })
      .eq("status", "faltou")
      .gte("inicio_em", ctx.intervalo.inicio.toISOString())
      .lte("inicio_em", ctx.intervalo.fim.toISOString());
    if (error) return [];
    return [{ id: "agenda.faltas", rotulo: "Faltas na agenda", detalhe: ctx.periodo === "hoje" ? "hoje" : `nos últimos ${ctx.intervalo.baldes.length} dias`, quantidade: count ?? 0, href: "/agenda?faltas=1", icone: "calendar-x" }];
  } catch {
    return [];
  }
}

/** Faltas dos últimos `dias` dias, da mais recente para a mais antiga (a lista de /agenda?faltas=1). */
export async function listarFaltas(dias = 30): Promise<Compromisso[]> {
  const ate = new Date();
  const lista = await listarCompromissos({ de: new Date(ate.getTime() - dias * 86_400_000), ate });
  return lista.filter((c) => c.status === "faltou").reverse();
}

/** Seção "Hoje" do Início: os compromissos do dia, em ordem de hora. */
export async function hoje(): Promise<ItemDeHoje[]> {
  try {
    const { lista, fuso, dia } = await compromissosDeHoje();
    return lista.map((c) => ({
      id: c.id,
      modulo: "agenda" as const,
      hora: formatarHora(new Date(c.inicio_em), fuso),
      titulo: c.titulo,
      detalhe: [c.lead?.nome, c.responsavel?.nome, c.status !== "agendado" ? ROTULO_DO_STATUS[c.status] : null].filter(Boolean).join(" · ") || null,
      href: `/agenda?dia=${dia}`,
      feito: c.status === "realizado",
    }));
  } catch {
    return [];
  }
}
