import "server-only";
import { cache } from "react";
import type { Kpi } from "@/lib/recria/tipos";
import type { ContextoDoPainel, ItemDeAtencao, ItemDeHoje, KpiDoPainel } from "@/modulos/tipos";
import { somarPorBalde } from "@/lib/inicio/periodo";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { criarClienteServidor } from "@/lib/supabase/server";
import { formatarHora } from "@/lib/agenda/fuso";
import { fusoDaEmpresa } from "@/lib/agenda/fuso-da-empresa";
import { agrupar, prioridadeValida, rotuloDoPrazo } from "@/lib/atividades/agrupar";
import type { Atividade, LeadResumo, Pessoa, StatusAtividade } from "@/lib/atividades/tipos";

// Camada de acesso a dados das Atividades. Leituras e escritas da tela passam pela RLS
// (cliente do servidor). Só criarAtividadeDaAutomacao usa a chave secreta: a automação
// roda sem sessão (pg_cron → /api/tarefas/automacoes) e grava em nome da empresa.

export type { Atividade, LeadResumo, Pessoa, StatusAtividade };

const COLUNAS =
  "id, empresa_id, titulo, descricao, status, prioridade, vence_em, responsavel_id, lead_id, origem, automacao_execucao_id, automacao_passo, concluida_em, concluida_por, criado_por, criado_em, atualizado_em, lead:lead_id(id, nome, telefone), responsavel:responsavel_id(id, nome)";

/**
 * Pendentes (todas) + feitas recentes (últimos 30 dias, até 100), opcionalmente de um
 * responsável. Canceladas ficam de fora. A ordem fina é de lib/atividades/agrupar.
 */
export async function listarAtividades(opcoes: { responsavelId?: string | null; feitasDesde?: Date; limiteFeitas?: number } = {}): Promise<Atividade[]> {
  const supabase = await criarClienteServidor();
  const desde = opcoes.feitasDesde ?? new Date(Date.now() - 30 * 86_400_000);
  let pendentes = supabase.from("atividade").select(COLUNAS).eq("status", "pendente").order("vence_em", { ascending: true, nullsFirst: false }).limit(1000);
  let feitas = supabase.from("atividade").select(COLUNAS).eq("status", "feita").gte("concluida_em", desde.toISOString()).order("concluida_em", { ascending: false }).limit(opcoes.limiteFeitas ?? 100);
  if (opcoes.responsavelId) {
    pendentes = pendentes.eq("responsavel_id", opcoes.responsavelId);
    feitas = feitas.eq("responsavel_id", opcoes.responsavelId);
  }
  const [p, f] = await Promise.all([pendentes, feitas]);
  if (p.error) throw new Error(`Não deu para ler as atividades: ${p.error.message}`);
  if (f.error) throw new Error(`Não deu para ler as atividades feitas: ${f.error.message}`);
  return [...(p.data ?? []), ...(f.data ?? [])] as unknown as Atividade[];
}

export async function atividadePorId(id: string): Promise<Atividade | null> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("atividade").select(COLUNAS).eq("id", id).maybeSingle();
  return (data as unknown as Atividade | null) ?? null;
}

/** Pessoas ativas da empresa, para "Responsável" e o filtro de dono. */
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

// ─── Para a frente 10 (automações) ──────────────────────────────────────────

export interface EntradaDaAutomacao {
  empresa_id: string;
  titulo: string;
  descricao?: string | null;
  /** Dono da tarefa; nulo = sem dono (aparece para todos). */
  responsavel_id?: string | null;
  lead_id?: string | null;
  /** Prazo (ISO ou Date); nulo = sem prazo. */
  vence_em?: string | Date | null;
  prioridade?: number;
  /** Chave de idempotência: (automacao_execucao_id, automacao_passo) é única no banco. */
  automacao_execucao_id: string;
  automacao_passo: number;
}

export type ResultadoDaAutomacao =
  | { ok: true; atividade: Atividade; duplicada: false }
  | { ok: true; atividade: Atividade | null; duplicada: true }
  | { ok: false; erro: string; codigo?: string };

/**
 * Cria a tarefa de um passo `criar_tarefa` em nome da empresa (chave secreta, sem
 * sessão). Repetir o mesmo (execução, passo) devolve `duplicada: true` com a tarefa já
 * existente — o motor pode chamar de novo sem medo (23505 do índice parcial da 0004).
 */
export async function criarAtividadeDaAutomacao(entrada: EntradaDaAutomacao): Promise<ResultadoDaAutomacao> {
  const admin = criarClienteAdmin();
  const venceEm = entrada.vence_em ? (entrada.vence_em instanceof Date ? entrada.vence_em : new Date(entrada.vence_em)) : null;
  const linha = {
    empresa_id: entrada.empresa_id,
    titulo: String(entrada.titulo ?? "").trim().slice(0, 200) || "Tarefa da automação",
    descricao: entrada.descricao ? String(entrada.descricao).slice(0, 4000) : null,
    responsavel_id: entrada.responsavel_id ?? null,
    lead_id: entrada.lead_id ?? null,
    vence_em: venceEm && Number.isFinite(venceEm.getTime()) ? venceEm.toISOString() : null,
    prioridade: prioridadeValida(entrada.prioridade),
    origem: "automacao" as const,
    automacao_execucao_id: entrada.automacao_execucao_id,
    automacao_passo: entrada.automacao_passo,
  };
  const { data, error } = await admin.from("atividade").insert(linha).select(COLUNAS).single();
  if (!error) return { ok: true, atividade: data as unknown as Atividade, duplicada: false };
  if (error.code === "23505") {
    const { data: existente } = await admin
      .from("atividade")
      .select(COLUNAS)
      .eq("automacao_execucao_id", entrada.automacao_execucao_id)
      .eq("automacao_passo", entrada.automacao_passo)
      .maybeSingle();
    return { ok: true, atividade: (existente as unknown as Atividade | null) ?? null, duplicada: true };
  }
  return { ok: false, erro: error.message, codigo: error.code };
}

// ─── Início (KPI e seção "Hoje") ────────────────────────────────────────────

const gruposDeHoje = cache(async () => {
  const [fuso, atividades] = await Promise.all([fusoDaEmpresa(), listarAtividades({ limiteFeitas: 1 })]);
  return { fuso, grupos: agrupar(atividades, new Date(), fuso) };
});

/** "Tarefas de hoje" = Hoje + sem prazo (pendentes), com as atrasadas na variação. Engole o próprio erro. */
export async function kpis(): Promise<Kpi[]> {
  try {
    const { grupos } = await gruposDeHoje();
    const atrasadas = grupos.atrasadas.length;
    return [
      {
        id: "atividades.hoje",
        rotulo: "Tarefas de hoje",
        valor: String(grupos.hoje.length),
        variacao: atrasadas ? `${atrasadas} atrasada${atrasadas === 1 ? "" : "s"}` : undefined,
        href: "/atividades",
      },
    ];
  } catch {
    return [{ id: "atividades.hoje", rotulo: "Tarefas de hoje", valor: "–", href: "/atividades" }];
  }
}

/**
 * Número do Início no período: "Tarefas de hoje" (pendentes de hoje), com as atrasadas no lugar
 * da variação e a sparkline das tarefas concluídas em cada dia (ou hora) do período.
 */
export async function painel(ctx: ContextoDoPainel): Promise<KpiDoPainel[]> {
  try {
    const supabase = await criarClienteServidor();
    const [{ grupos }, feitas] = await Promise.all([
      gruposDeHoje(),
      supabase.from("atividade").select("concluida_em").eq("status", "feita").gte("concluida_em", ctx.intervalo.inicio.toISOString()).limit(5000),
    ]);
    const atrasadas = grupos.atrasadas.length;
    const serie = somarPorBalde((feitas.data ?? []) as { concluida_em: string | null }[], ctx.intervalo.baldes, (a) => a.concluida_em);
    return [
      {
        id: "atividades.hoje",
        rotulo: "Tarefas de hoje",
        valor: String(grupos.hoje.length),
        atual: grupos.hoje.length,
        serie,
        descricaoDaSerie: ctx.periodo === "hoje" ? "tarefas concluídas por hora hoje" : "tarefas concluídas por dia",
        detalhe: atrasadas ? { texto: `${atrasadas} atrasada${atrasadas === 1 ? "" : "s"}`, tom: "erro" } : { texto: "nenhuma atrasada", tom: "sucesso" },
        href: "/atividades",
      },
    ];
  } catch {
    return [{ id: "atividades.hoje", rotulo: "Tarefas de hoje", valor: "–", href: "/atividades" }];
  }
}

/** "Pede atenção": as tarefas com o prazo vencido (a seção Atrasadas da tela). */
export async function atencao(): Promise<ItemDeAtencao[]> {
  try {
    const { grupos } = await gruposDeHoje();
    return [{ id: "atividades.atrasadas", rotulo: "Tarefas atrasadas", detalhe: "prazo vencido", quantidade: grupos.atrasadas.length, href: "/atividades#atrasadas", icone: "clock" }];
  } catch {
    return [];
  }
}

/** Seção "Hoje" do Início: atrasadas primeiro, depois as de hoje (até 10). */
export async function hoje(): Promise<ItemDeHoje[]> {
  try {
    const { fuso, grupos } = await gruposDeHoje();
    return [...grupos.atrasadas, ...grupos.hoje].slice(0, 10).map((a) => ({
      id: a.id,
      modulo: "atividades" as const,
      hora: a.vence_em ? formatarHora(new Date(a.vence_em), fuso) : null,
      titulo: a.titulo,
      detalhe: [grupos.atrasadas.includes(a) ? `Atrasada (${rotuloDoPrazo(a.vence_em, new Date(), fuso)})` : null, a.lead?.nome, a.responsavel?.nome].filter(Boolean).join(" · ") || null,
      href: "/atividades",
      feito: false,
    }));
  } catch {
    return [];
  }
}
