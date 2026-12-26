import "server-only";
import { cache } from "react";
import { criarClienteServidor } from "@/lib/supabase/server";
import { contarVivosPorBalde } from "@/lib/inicio/periodo";
import { clienteDoContexto, type ContextoDeKpis, type ContextoDoPainel, type ItemDeAtencao, type Kpi, type KpiDoPainel } from "@/modulos/tipos";
import { moeda } from "@/lib/utils/formatos";

// Leituras do CRM. Tudo passa pela RLS do usuário logado (criarClienteServidor).

export type TipoEtapa = "normal" | "ganho" | "perdido";
export type StatusLead = "ativo" | "ganho" | "perdido" | "arquivado";

export interface Funil {
  id: string;
  empresa_id: string;
  nome: string;
  cor: string | null;
  padrao: boolean;
  posicao: number;
}

export interface Etapa {
  id: string;
  empresa_id: string;
  funil_id: string;
  nome: string;
  cor: string | null;
  posicao: number;
  tipo: TipoEtapa;
}

export interface Lead {
  id: string;
  empresa_id: string;
  nome: string;
  telefone: string | null;
  email: string | null;
  funil_id: string;
  etapa_id: string;
  responsavel_id: string | null;
  origem: string | null;
  status: StatusLead;
  valor_estimado_centavos: number;
  etiquetas: string[];
  etapa_desde: string;
  observacoes: string | null;
  criado_por: string | null;
  criado_em: string;
  atualizado_em: string;
  /** A última mensagem do WhatsApp (0010); a ficha abre na Conversa quando há. */
  ultima_mensagem_em?: string | null;
  nao_lidas?: number;
  responsavel?: { id: string; nome: string } | null;
  /** 0012: a foto do WhatsApp, a pausa e a chave da IA neste contato. */
  foto_url?: string | null;
  foto_buscada_em?: string | null;
  ia_pausada_ate?: string | null;
  ia_desligada?: boolean;
}

export interface LeadNota {
  id: string;
  lead_id: string;
  texto: string;
  criado_por: string | null;
  criado_em: string;
  autor?: { nome: string } | null;
}

export interface LeadEvento {
  id: number;
  lead_id: string;
  tipo: string;
  descricao: string;
  dados: Record<string, unknown> | null;
  ator: "usuario" | "automacao" | "sistema";
  criado_por: string | null;
  criado_em: string;
  autor?: { nome: string } | null;
}

// O responsável vem pela FK composta (responsavel_id, empresa_id) → usuario: o PostgREST não acha a
// relação pela coluna sozinha ("responsavel:responsavel_id(…)" dá PGRST200 e o kanban vinha vazio),
// e lead tem outra FK para usuario (criado_por), então a dica é o nome da restrição.
export const COLUNAS_LEAD =
  "id, empresa_id, nome, telefone, email, funil_id, etapa_id, responsavel_id, origem, status, valor_estimado_centavos, etiquetas, etapa_desde, observacoes, criado_por, criado_em, atualizado_em, ultima_mensagem_em, nao_lidas, foto_url, foto_buscada_em, ia_pausada_ate, ia_desligada, responsavel:usuario!lead_responsavel_id_empresa_id_fkey(id, nome)";

export const STATUS_ROTULO: Record<StatusLead, string> = { ativo: "Ativo", ganho: "Ganho", perdido: "Perdido", arquivado: "Arquivado" };

/** Funis da empresa, padrão primeiro. */
export const funis = cache(async (): Promise<Funil[]> => {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("funil").select("id, empresa_id, nome, cor, padrao, posicao").order("padrao", { ascending: false }).order("posicao").order("nome");
  return (data ?? []) as Funil[];
});

export function funilEscolhido(lista: Funil[], id: string | undefined | null): Funil | null {
  return (id && lista.find((f) => f.id === id)) || lista.find((f) => f.padrao) || lista[0] || null;
}

export const etapasDoFunil = cache(async (funilId: string): Promise<Etapa[]> => {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("etapa").select("id, empresa_id, funil_id, nome, cor, posicao, tipo").eq("funil_id", funilId).order("posicao");
  return (data ?? []) as Etapa[];
});

export const todasAsEtapas = cache(async (): Promise<Etapa[]> => {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("etapa").select("id, empresa_id, funil_id, nome, cor, posicao, tipo").order("posicao");
  return (data ?? []) as Etapa[];
});

export interface FiltroDoFunil {
  responsavelId?: string | null;
  busca?: string | null;
  /** Inclui ganhos/perdidos (padrão sim; arquivados nunca). */
  fechados?: boolean;
}

/** Leads do funil para o kanban (até 500; arquivados ficam fora). */
export async function leadsDoFunil(funilId: string, filtro: FiltroDoFunil = {}): Promise<Lead[]> {
  const supabase = await criarClienteServidor();
  let consulta = supabase.from("lead").select(COLUNAS_LEAD).eq("funil_id", funilId).neq("status", "arquivado").order("etapa_desde", { ascending: false }).limit(500);
  if (filtro.responsavelId) consulta = consulta.eq("responsavel_id", filtro.responsavelId);
  if (filtro.fechados === false) consulta = consulta.eq("status", "ativo");
  const termo = limparBusca(filtro.busca);
  if (termo) consulta = consulta.or(`nome.ilike.%${termo}%,telefone.ilike.%${termo}%,email.ilike.%${termo}%`);
  const { data } = await consulta;
  return (data ?? []) as unknown as Lead[];
}

export interface FiltroDaLista {
  q?: string | null;
  status?: StatusLead | "todos" | null;
  responsavelId?: string | null;
  /** Só ativos parados na mesma etapa há mais de DIAS_SEM_RESPOSTA dias: "Leads sem resposta". */
  parados?: boolean;
  limite?: number;
}

/** Lista plana (/crm/leads): busca por nome, telefone ou e-mail; filtro de status. */
export async function listarLeads(filtro: FiltroDaLista = {}): Promise<Lead[]> {
  const supabase = await criarClienteServidor();
  let consulta = supabase.from("lead").select(COLUNAS_LEAD).order("atualizado_em", { ascending: false }).limit(filtro.limite ?? 200);
  if (filtro.status && filtro.status !== "todos") consulta = consulta.eq("status", filtro.status);
  else if (!filtro.status) consulta = consulta.neq("status", "arquivado");
  if (filtro.responsavelId) consulta = consulta.eq("responsavel_id", filtro.responsavelId);
  if (filtro.parados) consulta = consulta.eq("status", "ativo").lt("etapa_desde", new Date(Date.now() - DIAS_SEM_RESPOSTA * 86_400_000).toISOString());
  const termo = limparBusca(filtro.q);
  if (termo) consulta = consulta.or(`nome.ilike.%${termo}%,telefone.ilike.%${termo}%,email.ilike.%${termo}%`);
  const { data } = await consulta;
  return (data ?? []) as unknown as Lead[];
}

/** Com cache() do React: o título da página (generateMetadata) e a ficha leem o lead uma vez só. */
export const leadPorId = cache(async (id: string): Promise<Lead | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("lead").select(COLUNAS_LEAD).eq("id", id).maybeSingle();
  return (data ?? null) as unknown as Lead | null;
});

export async function notasDoLead(leadId: string): Promise<LeadNota[]> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("lead_nota").select("id, lead_id, texto, criado_por, criado_em, autor:criado_por(nome)").eq("lead_id", leadId).order("criado_em", { ascending: false }).limit(100);
  return (data ?? []) as unknown as LeadNota[];
}

export async function eventosDoLead(leadId: string): Promise<LeadEvento[]> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("lead_evento").select("id, lead_id, tipo, descricao, dados, ator, criado_por, criado_em, autor:criado_por(nome)").eq("lead_id", leadId).order("id", { ascending: false }).limit(200);
  return (data ?? []) as unknown as LeadEvento[];
}

/** Tudo o que a ficha do lead mostra (sheet no kanban e na lista, página própria em /crm/leads/[id]). */
export interface TurnoDaIa {
  id: string;
  status: string;
  motivo: string | null;
  custo_usd: number | null;
  ferramentas: unknown;
  criado_em: string;
}

export interface FichaDoLead {
  lead: Lead;
  notas: LeadNota[];
  eventos: LeadEvento[];
  /** Etapas do funil do lead (para "Mover para"). */
  etapas: Etapa[];
  funil: Funil | null;
  /** 0012 (o card): todos os funis com as etapas (para "Mudar funil"), as respostas rápidas e os turnos da IA. */
  funis: (Funil & { etapas: Etapa[] })[];
  respostasRapidas: string[];
  turnosDaIa: TurnoDaIa[];
  /** A IA da empresa (Configurações › WhatsApp) está ligada? */
  iaDaEmpresaLigada: boolean;
}

/** As respostas rápidas da empresa (0012), na ordem; sem nenhuma gravada, vazio (a tela usa as padrão). */
export async function respostasRapidas(): Promise<string[]> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("resposta_rapida").select("texto, posicao").order("posicao").limit(12);
  return ((data ?? []) as { texto: string }[]).map((r) => r.texto);
}

export async function fichaDoLead(id: string): Promise<FichaDoLead | null> {
  const lead = await leadPorId(id);
  if (!lead) return null;
  const supabase = await criarClienteServidor();
  const [notas, eventos, etapas, lista, todas, respostas, turnos, ia] = await Promise.all([
    notasDoLead(id),
    eventosDoLead(id),
    etapasDoFunil(lead.funil_id),
    funis(),
    todasAsEtapas(),
    respostasRapidas(),
    // a RLS da 0010 só mostra os turnos para quem configura o WhatsApp
    supabase.from("ia_turno").select("id, status, motivo, custo_usd, ferramentas, criado_em").eq("lead_id", id).order("criado_em", { ascending: false }).limit(10),
    supabase.from("ia_config").select("ativa").limit(1).maybeSingle(),
  ]);
  return {
    lead,
    notas,
    eventos,
    etapas,
    funil: lista.find((f) => f.id === lead.funil_id) ?? null,
    funis: lista.map((f) => ({ ...f, etapas: todas.filter((e) => e.funil_id === f.id) })),
    respostasRapidas: respostas,
    turnosDaIa: (turnos.data ?? []) as TurnoDaIa[],
    iaDaEmpresaLigada: !!(ia.data as { ativa?: boolean } | null)?.ativa,
  };
}

/** Quantos leads (inclusive arquivados) há em cada etapa: a etapa com lead não se apaga. */
export async function contagemPorEtapa(): Promise<Record<string, number>> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("lead").select("etapa_id").limit(20000);
  const contagem: Record<string, number> = {};
  for (const { etapa_id } of (data ?? []) as { etapa_id: string }[]) contagem[etapa_id] = (contagem[etapa_id] ?? 0) + 1;
  return contagem;
}

/** Origens já usadas (sugestões no formulário). */
export async function origensUsadas(): Promise<string[]> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("lead").select("origem").not("origem", "is", null).order("atualizado_em", { ascending: false }).limit(200);
  return [...new Set(((data ?? []) as { origem: string | null }[]).map((l) => l.origem).filter((o): o is string => Boolean(o)))].slice(0, 12);
}

/** Agrupa os leads por etapa (puro; serve ao kanban e aos cabeçalhos com contagem e soma). */
export function agruparPorEtapa(etapas: Etapa[], leads: Lead[]): Map<string, { etapa: Etapa; leads: Lead[]; total: number; valor_centavos: number }> {
  const mapa = new Map(etapas.map((e) => [e.id, { etapa: e, leads: [] as Lead[], total: 0, valor_centavos: 0 }]));
  for (const lead of leads) {
    const coluna = mapa.get(lead.etapa_id);
    if (!coluna) continue;
    coluna.leads.push(lead);
    coluna.total += 1;
    coluna.valor_centavos += Number(lead.valor_estimado_centavos) || 0;
  }
  return mapa;
}

/** CSV dos leads (Configurações › Dados). Aspas dobradas; separador ";" (Excel pt-BR). */
export function leadsParaCsv(leads: Lead[], etapas: Etapa[]): string {
  const nomeDaEtapa = new Map(etapas.map((e) => [e.id, e.nome]));
  const campo = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const linhas = [
    ["nome", "telefone", "email", "etapa", "status", "valor_estimado", "origem", "etiquetas", "responsavel", "etapa_desde", "criado_em", "observacoes"].join(";"),
    ...leads.map((l) =>
      [l.nome, l.telefone, l.email, nomeDaEtapa.get(l.etapa_id) ?? "", STATUS_ROTULO[l.status], (Number(l.valor_estimado_centavos) / 100).toFixed(2).replace(".", ","), l.origem, l.etiquetas.join(", "), l.responsavel?.nome ?? "", l.etapa_desde, l.criado_em, l.observacoes].map(campo).join(";"),
    ),
  ];
  return "﻿" + linhas.join("\r\n");
}

/** Desde quando um lead está fechado (ganho/perdido: quando entrou na etapa; arquivado: o último toque). */
function fechadoEm(l: { status: StatusLead; etapa_desde: string; atualizado_em: string }): number | null {
  if (l.status === "ativo") return null;
  return new Date(l.status === "arquivado" ? l.atualizado_em : l.etapa_desde).getTime();
}

/**
 * Número do Início no período: "Negócios abertos" agora, comparado com os abertos no começo do
 * período, e a sparkline dos abertos no fim de cada dia (criado antes e ainda não fechado).
 */
export async function painelDoCrm(ctx: ContextoDoPainel): Promise<KpiDoPainel[]> {
  try {
    const supabase = clienteDoContexto(ctx);
    const { data, error } = await supabase.from("lead").select("status, criado_em, etapa_desde, atualizado_em").limit(5000);
    if (error) throw new Error(error.message);
    const leads = (data ?? []) as { status: StatusLead; criado_em: string; etapa_desde: string; atualizado_em: string }[];
    const aberto = (l: (typeof leads)[number], t: Date) => {
      if (new Date(l.criado_em).getTime() > t.getTime()) return false;
      const fim = fechadoEm(l);
      return fim === null || fim > t.getTime();
    };
    const atual = leads.filter((l) => l.status === "ativo").length;
    const serie = contarVivosPorBalde(leads, ctx.intervalo.baldes, aberto);
    serie[serie.length - 1] = atual;
    return [
      {
        id: "crm.negocios_abertos",
        rotulo: "Negócios abertos",
        valor: String(atual),
        atual,
        anterior: leads.filter((l) => aberto(l, ctx.intervalo.inicio)).length,
        serie,
        descricaoDaSerie: ctx.periodo === "hoje" ? "negócios abertos a cada hora de hoje" : "negócios abertos no fim de cada dia",
        href: "/crm",
      },
    ];
  } catch (e) {
    console.error("[crm] painel:", e instanceof Error ? e.message : e);
    return [];
  }
}

/** Há quantos dias um lead ativo parado na etapa conta como "sem resposta" no Início. */
export const DIAS_SEM_RESPOSTA = 3;

/** "Pede atenção": leads ativos parados na mesma etapa há mais de 3 dias (/crm/leads?parados=1). */
export async function atencaoDoCrm(ctx: ContextoDoPainel): Promise<ItemDeAtencao[]> {
  try {
    const supabase = clienteDoContexto(ctx);
    const limite = new Date(ctx.agora.getTime() - DIAS_SEM_RESPOSTA * 86_400_000).toISOString();
    const { count, error } = await supabase.from("lead").select("id", { count: "exact", head: true }).eq("status", "ativo").lt("etapa_desde", limite);
    if (error) return [];
    return [{ id: "crm.sem_resposta", rotulo: "Leads sem resposta", detalhe: `parados há mais de ${DIAS_SEM_RESPOSTA} dias`, quantidade: count ?? 0, href: "/crm/leads?parados=1", icone: "message-square" }];
  } catch {
    return [];
  }
}

/** KPIs do Início: negócios abertos e ganhos no mês (valor). */
export async function kpisDoCrm(ctx: ContextoDeKpis): Promise<Kpi[]> {
  try {
    const supabase = clienteDoContexto(ctx);
    const inicioDoMes = new Date(ctx.agora.getFullYear(), ctx.agora.getMonth(), 1).toISOString();
    const [abertos, ganhos] = await Promise.all([
      supabase.from("lead").select("id", { count: "exact", head: true }).eq("status", "ativo"),
      supabase.from("lead").select("valor_estimado_centavos").eq("status", "ganho").gte("atualizado_em", inicioDoMes),
    ]);
    const ganhosLista = (ganhos.data ?? []) as { valor_estimado_centavos: number }[];
    const valorGanho = ganhosLista.reduce((s, l) => s + (Number(l.valor_estimado_centavos) || 0), 0);
    return [
      { id: "crm.negocios_abertos", rotulo: "Negócios abertos", valor: String(abertos.count ?? 0), href: "/crm" },
      { id: "crm.ganhos_no_mes", rotulo: "Ganhos no mês", valor: moeda(valorGanho, { semCentavos: true }), variacao: `${ganhosLista.length} ${ganhosLista.length === 1 ? "negócio" : "negócios"}`, href: "/crm/leads?status=ganho" },
    ];
  } catch (e) {
    console.error("[crm] kpis:", e instanceof Error ? e.message : e);
    return [];
  }
}

function limparBusca(valor: string | null | undefined): string {
  return (valor ?? "").trim().replace(/[%_,()\\]/g, " ").replace(/\s+/g, " ").slice(0, 80);
}
