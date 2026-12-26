import "server-only";
import { normalizarControle, motorVivo } from "@/lib/automacoes/controle";
import { normalizarDefinicao } from "@/lib/automacoes/definicao";
import type { NomesParaFrase } from "@/lib/automacoes/frase";
import { criarClienteServidor } from "@/lib/supabase/server";
import { clienteDoContexto, type ContextoDeKpis, type Kpi } from "@/modulos/tipos";
import type { AutomacaoDaLista, AutomacaoParaEditar, ControleDaTela, DescarteDoHistorico, ExecucaoDoHistorico, LeadParaTeste, OpcoesDoEditor, PassoDoHistorico } from "./tipos";

// Leituras do módulo Automações com a sessão da pessoa (RLS: só a empresa dela).
// A escrita é só por RPC (acoes.ts, com a chave secreta depois de conferir a sessão).

const DIA = 86_400_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function idValido(id: string | null | undefined): id is string {
  return typeof id === "string" && UUID.test(id);
}

/** O interruptor do motor (uma linha) e se o motor deu sinal de vida há pouco. */
export async function lerControleDaTela(): Promise<ControleDaTela | null> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.from("automacao_controle").select("modo, captura_ligada, motor_visto_em").limit(1).maybeSingle();
  if (error) {
    console.error("[automacoes] controle:", error.code, error.message);
    return null;
  }
  const c = normalizarControle(data as Record<string, unknown> | null);
  return c ? { ...c, vivo: motorVivo(c) } : null;
}

export async function listarAutomacoes(): Promise<AutomacaoDaLista[]> {
  const supabase = await criarClienteServidor();
  const desde = new Date(Date.now() - 7 * DIA).toISOString();
  const [regras, execucoes] = await Promise.all([
    supabase.from("automacao").select("id, nome, descricao, status, status_motivo, versao, definicao, atualizado_em").is("excluida_em", null).order("criado_em", { ascending: false }).limit(200),
    supabase.from("automacao_execucao").select("automacao_id, status, iniciada_em").gte("iniciada_em", desde).order("iniciada_em", { ascending: false }).limit(5000),
  ]);
  if (regras.error) {
    console.error("[automacoes] listar:", regras.error.code, regras.error.message);
    return [];
  }
  const porRegra = new Map<string, { execucoes: number; simuladas: number; falhas: number; ultima_em: string | null }>();
  for (const x of (execucoes.data ?? []) as { automacao_id: string; status: string; iniciada_em: string }[]) {
    const r = porRegra.get(x.automacao_id) ?? { execucoes: 0, simuladas: 0, falhas: 0, ultima_em: null };
    r.execucoes += 1;
    if (x.status === "simulada") r.simuladas += 1;
    if (x.status === "falhou") r.falhas += 1;
    r.ultima_em ??= x.iniciada_em;
    porRegra.set(x.automacao_id, r);
  }
  return (regras.data ?? []).map((a) => ({
    id: a.id as string,
    nome: a.nome as string,
    descricao: (a.descricao as string | null) ?? null,
    status: a.status as AutomacaoDaLista["status"],
    status_motivo: (a.status_motivo as string | null) ?? null,
    versao: Number(a.versao) || 1,
    definicao: normalizarDefinicao(a.definicao),
    atualizado_em: a.atualizado_em as string,
    ...(porRegra.get(a.id as string) ?? { execucoes: 0, simuladas: 0, falhas: 0, ultima_em: null }),
  }));
}

export async function automacaoPorId(id: string): Promise<AutomacaoParaEditar | null> {
  if (!idValido(id)) return null;
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("automacao").select("id, nome, descricao, status, versao, definicao").eq("id", id).is("excluida_em", null).maybeSingle();
  if (!data) return null;
  return { id: data.id, nome: data.nome, descricao: data.descricao ?? null, status: data.status, versao: Number(data.versao) || 1, definicao: normalizarDefinicao(data.definicao) };
}

/** Funis com as colunas, a equipe e as origens já usadas (para os seletores do editor). */
export async function opcoesDoEditor(): Promise<OpcoesDoEditor> {
  const supabase = await criarClienteServidor();
  const [funis, etapas, usuarios, origens] = await Promise.all([
    supabase.from("funil").select("id, nome, posicao").order("posicao"),
    supabase.from("etapa").select("id, funil_id, nome, tipo, posicao").order("posicao"),
    supabase.from("usuario").select("id, nome, ativo").order("nome"),
    supabase.from("lead").select("origem").not("origem", "is", null).order("criado_em", { ascending: false }).limit(500),
  ]);
  const colunas = (etapas.data ?? []) as { id: string; funil_id: string; nome: string; tipo: string }[];
  return {
    funis: ((funis.data ?? []) as { id: string; nome: string }[]).map((f) => ({ id: f.id, nome: f.nome, etapas: colunas.filter((e) => e.funil_id === f.id).map((e) => ({ id: e.id, nome: e.nome, tipo: e.tipo })) })),
    usuarios: ((usuarios.data ?? []) as { id: string; nome: string; ativo: boolean }[]).map((u) => ({ id: u.id, nome: u.nome, ativo: u.ativo !== false })),
    origens: [...new Set(((origens.data ?? []) as { origem: string | null }[]).map((o) => (o.origem ?? "").trim()).filter(Boolean))].slice(0, 30),
  };
}

/** Os nomes que a frase "Quando X → Faça Y" usa (colunas, funis, pessoas). */
export function nomesDasOpcoes(opcoes: OpcoesDoEditor): NomesParaFrase {
  return {
    etapas: new Map(opcoes.funis.flatMap((f) => f.etapas.map((e) => [e.id, e.nome] as const))),
    funis: new Map(opcoes.funis.map((f) => [f.id, f.nome] as const)),
    usuarios: new Map(opcoes.usuarios.map((u) => [u.id, u.nome] as const)),
  };
}

/** Execuções recentes (de uma automação ou de todas), com os passos e o nome do lead. */
export async function historico({ automacaoId = null, limite = 50, status = null }: { automacaoId?: string | null; limite?: number; status?: string | null } = {}): Promise<ExecucaoDoHistorico[]> {
  const supabase = await criarClienteServidor();
  let q = supabase
    .from("automacao_execucao")
    .select("id, automacao_id, lead_id, status, motivo, alerta, versao, passo_atual, proximo_em, iniciada_em, terminada_em")
    .order("iniciada_em", { ascending: false })
    .limit(Math.min(Math.max(limite, 1), 200));
  if (automacaoId) q = q.eq("automacao_id", automacaoId);
  if (status) q = q.eq("status", status);
  const { data, error } = await q;
  if (error) {
    console.error("[automacoes] histórico:", error.code, error.message);
    return [];
  }
  const execucoes = (data ?? []) as Omit<ExecucaoDoHistorico, "automacao_nome" | "lead_nome" | "passos">[];
  if (execucoes.length === 0) return [];
  const ids = execucoes.map((x) => x.id);
  const [passos, leads, regras] = await Promise.all([
    supabase.from("automacao_execucao_passo").select("execucao_id, indice, tipo, tentativa, status, erro, resultado, terminado_em").in("execucao_id", ids).order("indice").order("tentativa"),
    supabase.from("lead").select("id, nome").in("id", [...new Set(execucoes.map((x) => x.lead_id))]),
    supabase.from("automacao").select("id, nome").in("id", [...new Set(execucoes.map((x) => x.automacao_id))]),
  ]);
  const passosPorExecucao = new Map<string, PassoDoHistorico[]>();
  for (const p of (passos.data ?? []) as (PassoDoHistorico & { execucao_id: string })[]) {
    const lista = passosPorExecucao.get(p.execucao_id) ?? [];
    lista.push({ indice: p.indice, tipo: p.tipo, tentativa: p.tentativa, status: p.status, erro: p.erro, resultado: p.resultado, terminado_em: p.terminado_em });
    passosPorExecucao.set(p.execucao_id, lista);
  }
  const nomeDoLead = new Map(((leads.data ?? []) as { id: string; nome: string }[]).map((l) => [l.id, l.nome]));
  const nomeDaRegra = new Map(((regras.data ?? []) as { id: string; nome: string }[]).map((r) => [r.id, r.nome]));
  return execucoes.map((x) => ({
    ...x,
    automacao_nome: nomeDaRegra.get(x.automacao_id) ?? "Automação apagada",
    lead_nome: nomeDoLead.get(x.lead_id) ?? "Lead apagado",
    passos: passosPorExecucao.get(x.id) ?? [],
  }));
}

/** "Por que não rodou": os descartes recentes de uma automação (ficam 14 dias). */
export async function descartes(automacaoId: string, limite = 30): Promise<DescarteDoHistorico[]> {
  if (!idValido(automacaoId)) return [];
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("automacao_descarte").select("id, automacao_id, lead_id, motivo, detalhe, criado_em").eq("automacao_id", automacaoId).order("criado_em", { ascending: false }).limit(limite);
  const linhas = (data ?? []) as Omit<DescarteDoHistorico, "lead_nome">[];
  if (linhas.length === 0) return [];
  const { data: leads } = await supabase.from("lead").select("id, nome").in("id", [...new Set(linhas.map((d) => d.lead_id))]);
  const nome = new Map(((leads ?? []) as { id: string; nome: string }[]).map((l) => [l.id, l.nome]));
  return linhas.map((d) => ({ ...d, lead_nome: nome.get(d.lead_id) ?? "Lead apagado" }));
}

/** Busca de leads para o "Testar com um lead" (os mais recentes quando o termo é vazio). */
export async function buscarLeads(termo: string, limite = 8): Promise<LeadParaTeste[]> {
  const supabase = await criarClienteServidor();
  let q = supabase.from("lead").select("id, nome, etapa_id").order("atualizado_em", { ascending: false }).limit(limite);
  const t = termo.trim().replace(/[%_,()]/g, " ").slice(0, 60);
  if (t) q = q.ilike("nome", `%${t}%`);
  const { data } = await q;
  const lista = (data ?? []) as { id: string; nome: string; etapa_id: string | null }[];
  const etapaIds = [...new Set(lista.map((l) => l.etapa_id).filter((x): x is string => !!x))];
  const { data: etapas } = etapaIds.length ? await supabase.from("etapa").select("id, nome").in("id", etapaIds) : { data: [] };
  const nome = new Map(((etapas ?? []) as { id: string; nome: string }[]).map((e) => [e.id, e.nome]));
  return lista.map((l) => ({ id: l.id, nome: l.nome, etapa: l.etapa_id ? (nome.get(l.etapa_id) ?? null) : null }));
}

/** KPIs do Início: automações ativas e execuções nas últimas 24 h. Engole o próprio erro. */
export async function kpisDasAutomacoes(ctx: ContextoDeKpis): Promise<Kpi[]> {
  try {
    const supabase = clienteDoContexto(ctx);
    const desde = new Date(ctx.agora.getTime() - DIA).toISOString();
    const [ativas, execucoes] = await Promise.all([
      supabase.from("automacao").select("id", { count: "exact", head: true }).eq("status", "ativa").is("excluida_em", null),
      supabase.from("automacao_execucao").select("id", { count: "exact", head: true }).gte("iniciada_em", desde),
    ]);
    return [
      { id: "automacoes_ativas", rotulo: "Automações ativas", valor: String(ativas.count ?? 0), href: "/automacoes" },
      { id: "automacoes_execucoes_24h", rotulo: "Automações nas últimas 24 h", valor: String(execucoes.count ?? 0), href: "/automacoes/historico" },
    ];
  } catch (e) {
    console.error("[automacoes] kpis:", e instanceof Error ? e.message : e);
    return [];
  }
}
