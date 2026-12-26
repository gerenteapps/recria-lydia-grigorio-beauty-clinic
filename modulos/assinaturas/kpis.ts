import type { SupabaseClient } from "@supabase/supabase-js";
import type { ContextoDeKpis, Kpi } from "@/lib/recria/tipos";
import { contarVivosPorBalde, somarPorBalde } from "@/lib/inicio/periodo";
import type { ContextoDoPainel, ItemDeAtencao, KpiDoPainel, PagamentoResumido } from "@/modulos/tipos";
import { moeda } from "@/lib/utils";
import { ROTULO_DA_COBRANCA, type StatusCobranca } from "./status";

// Ganchos do Início (D-013): `kpis(ctx)` e `ultimosPagamentos(ctx, limite)`. Usam o cliente do
// contexto (sessão da pessoa, RLS) e não importam "server-only", para o manifesto continuar
// importável fora do Next (gerador, testes). Cada função engole o próprio erro: o Início só pula.

const FUSO = "America/Sao_Paulo";

/** 1º dia do mês corrente em São Paulo, como instante ISO (o Brasil não tem horário de verão desde 2019). */
export function inicioDoMes(agora: Date = new Date()): string {
  const partes = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit" }).formatToParts(agora);
  const ano = partes.find((p) => p.type === "year")?.value ?? String(agora.getUTCFullYear());
  const mes = partes.find((p) => p.type === "month")?.value ?? String(agora.getUTCMonth() + 1).padStart(2, "0");
  return new Date(`${ano}-${mes}-01T00:00:00-03:00`).toISOString();
}

export interface ResumoDoMrr {
  assinantes_ativos: number;
  assinantes_atrasados: number;
  assinantes_pendentes: number;
  mrr_centavos: number;
}

export const MRR_ZERO: ResumoDoMrr = { assinantes_ativos: 0, assinantes_atrasados: 0, assinantes_pendentes: 0, mrr_centavos: 0 };

type Leitor = Pick<SupabaseClient, "from">;

/** v_mrr (security_invoker): uma linha por empresa; a RLS deixa só a da pessoa. */
export async function lerMrr(supabase: Leitor): Promise<ResumoDoMrr> {
  const { data, error } = await supabase.from("v_mrr").select("assinantes_ativos, assinantes_atrasados, assinantes_pendentes, mrr_centavos").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return MRR_ZERO;
  const linha = data as Record<string, unknown>;
  return {
    assinantes_ativos: Number(linha.assinantes_ativos) || 0,
    assinantes_atrasados: Number(linha.assinantes_atrasados) || 0,
    assinantes_pendentes: Number(linha.assinantes_pendentes) || 0,
    mrr_centavos: Number(linha.mrr_centavos) || 0,
  };
}

/** Soma das cobranças pagas desde o 1º dia do mês (São Paulo), em centavos. */
export async function lerReceitaDoMes(supabase: Leitor, agora: Date = new Date()): Promise<number> {
  const { data, error } = await supabase.from("cobranca").select("valor_centavos").eq("status", "paga").gte("paga_em", inicioDoMes(agora)).limit(5000);
  if (error) throw new Error(error.message);
  return ((data ?? []) as { valor_centavos: number }[]).reduce((soma, c) => soma + (Number(c.valor_centavos) || 0), 0);
}

export async function kpisDeAssinaturas(ctx: ContextoDeKpis): Promise<Kpi[]> {
  const supabase = ctx.supabase as Leitor;
  try {
    const [resumo, receita] = await Promise.all([lerMrr(supabase), lerReceitaDoMes(supabase, ctx.agora)]);
    return [
      {
        id: "assinaturas.ativos",
        rotulo: "Assinantes ativos",
        valor: String(resumo.assinantes_ativos),
        variacao: resumo.assinantes_atrasados ? `${resumo.assinantes_atrasados} em atraso` : undefined,
        href: "/assinaturas",
      },
      {
        id: "assinaturas.receita_do_mes",
        rotulo: "Receita do mês",
        valor: moeda(receita),
        variacao: `MRR ${moeda(resumo.mrr_centavos, { semCentavos: true })}`,
        href: "/assinaturas/cobrancas",
      },
    ];
  } catch {
    return [
      { id: "assinaturas.ativos", rotulo: "Assinantes ativos", valor: "–", href: "/assinaturas" },
      { id: "assinaturas.receita_do_mes", rotulo: "Receita do mês", valor: "–", href: "/assinaturas/cobrancas" },
    ];
  }
}

type AssinaturaDoPainel = { status: string; inicio_em: string | null; cancelada_em: string | null };
type PagamentoDoPainel = { valor_centavos: number; paga_em: string | null };

/** Tinha acesso no instante: começou (1º pagamento) antes e não foi cancelada até lá. */
function ativaEm(a: AssinaturaDoPainel, t: Date): boolean {
  if (a.status === "pendente" || !a.inicio_em || new Date(a.inicio_em).getTime() > t.getTime()) return false;
  return !a.cancelada_em || new Date(a.cancelada_em).getTime() > t.getTime();
}

/**
 * Números do Início no período: assinantes ativos (agora × no começo do período, sparkline dos
 * ativos no fim de cada dia) e a receita recebida no período (× o período anterior, por dia).
 */
export async function painelDeAssinaturas(ctx: ContextoDoPainel): Promise<KpiDoPainel[]> {
  const supabase = ctx.supabase as Leitor;
  const { intervalo } = ctx;
  const porHora = ctx.periodo === "hoje";
  try {
    const [assinaturas, pagas] = await Promise.all([
      supabase.from("assinatura").select("status, inicio_em, cancelada_em").limit(5000),
      supabase.from("cobranca").select("valor_centavos, paga_em").eq("status", "paga").gte("paga_em", intervalo.anteriorInicio.toISOString()).limit(5000),
    ]);
    if (assinaturas.error) throw new Error(assinaturas.error.message);
    if (pagas.error) throw new Error(pagas.error.message);
    const lista = (assinaturas.data ?? []) as AssinaturaDoPainel[];
    const ativos = lista.filter((a) => a.status === "ativa").length;
    const serieDeAtivos = contarVivosPorBalde(lista, intervalo.baldes, ativaEm);
    serieDeAtivos[serieDeAtivos.length - 1] = ativos;

    const pagamentos = (pagas.data ?? []) as PagamentoDoPainel[];
    const somaEntre = (de: Date, ate: Date) =>
      pagamentos.reduce((soma, c) => {
        const t = c.paga_em ? new Date(c.paga_em).getTime() : NaN;
        return t >= de.getTime() && t < ate.getTime() ? soma + (Number(c.valor_centavos) || 0) : soma;
      }, 0);
    const receita = somaEntre(intervalo.inicio, new Date(intervalo.fim.getTime() + 1));
    return [
      {
        id: "assinaturas.ativos",
        rotulo: "Assinantes ativos",
        valor: String(ativos),
        atual: ativos,
        anterior: lista.filter((a) => ativaEm(a, intervalo.inicio)).length,
        serie: serieDeAtivos,
        descricaoDaSerie: porHora ? "assinantes ativos a cada hora de hoje" : "assinantes ativos no fim de cada dia",
        href: "/assinaturas",
      },
      {
        id: "assinaturas.receita",
        rotulo: "Receita",
        doPeriodo: true,
        valor: moeda(receita),
        atual: receita,
        anterior: somaEntre(intervalo.anteriorInicio, intervalo.anteriorFim),
        serie: somarPorBalde(pagamentos, intervalo.baldes, (c) => c.paga_em, (c) => Number(c.valor_centavos) || 0),
        descricaoDaSerie: porHora ? "receita recebida por hora hoje" : "receita recebida por dia",
        href: "/assinaturas/cobrancas",
      },
    ];
  } catch {
    return [
      { id: "assinaturas.ativos", rotulo: "Assinantes ativos", valor: "–", href: "/assinaturas" },
      { id: "assinaturas.receita", rotulo: "Receita", doPeriodo: true, valor: "–", href: "/assinaturas/cobrancas" },
    ];
  }
}

/** "Pede atenção": cobranças pendentes ou vencidas (/assinaturas/cobrancas?status=pendente). */
export async function atencaoDeAssinaturas(ctx: ContextoDoPainel): Promise<ItemDeAtencao[]> {
  const supabase = ctx.supabase as Leitor;
  try {
    const { count, error } = await supabase.from("cobranca").select("id", { count: "exact", head: true }).in("status", ["pendente", "vencida"]);
    if (error) return [];
    return [{ id: "assinaturas.pendentes", rotulo: "Cobranças pendentes", detalhe: "aguardando o pagamento", quantidade: count ?? 0, href: "/assinaturas/cobrancas?status=pendente", icone: "receipt" }];
  } catch {
    return [];
  }
}

/** "Últimos pagamentos" do Início: as cobranças mais recentes (pagas ou não). */
export async function ultimosPagamentosDeAssinaturas(ctx: ContextoDeKpis, limite = 5): Promise<PagamentoResumido[]> {
  const supabase = ctx.supabase as Leitor;
  try {
    const { data, error } = await supabase
      .from("cobranca")
      .select("id, valor_centavos, status, paga_em, criado_em, cliente:cliente_id (nome)")
      .order("criado_em", { ascending: false })
      .limit(Math.min(Math.max(limite, 1), 20));
    if (error) return [];
    return ((data ?? []) as unknown as { id: string; valor_centavos: number; status: StatusCobranca; paga_em: string | null; criado_em: string; cliente: { nome?: string } | null }[]).map((c) => ({
      id: c.id,
      cliente: c.cliente?.nome ?? "Cliente",
      valor_centavos: Number(c.valor_centavos) || 0,
      status: ROTULO_DA_COBRANCA[c.status] ?? c.status,
      data: c.paga_em ?? c.criado_em,
      href: "/assinaturas/cobrancas",
    }));
  } catch {
    return [];
  }
}
