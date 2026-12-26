// Tipos dos módulos do template. O ManifestoDoModulo (com `kpis(ctx)`, D-013) vem da cópia do
// contrato em lib/recria/tipos.ts; aqui só o que o template acrescenta por cima dele.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { IntervaloDoPeriodo, PeriodoDoInicio } from "@/lib/inicio/periodo";
import type { ContextoDeKpis, ItemDeMenu, Kpi, ManifestoDoModulo, ModuloId, Papel } from "@/lib/recria/tipos";

export type { ContextoDeKpis, ItemDeMenu, Kpi, ManifestoDoModulo, ModuloId, Papel };

/** O `supabase` do contexto é `unknown` no contrato; aqui ele é o cliente do servidor (RLS da pessoa). */
export function clienteDoContexto(ctx: ContextoDeKpis): SupabaseClient {
  return ctx.supabase as SupabaseClient;
}

/** Uma linha da seção "Hoje" do Início (compromisso da agenda, tarefa do dia…). */
export interface ItemDeHoje {
  id: string;
  modulo: ModuloId;
  /** "09:30" ou null para o dia inteiro. */
  hora: string | null;
  titulo: string;
  detalhe?: string | null;
  href?: string;
  feito?: boolean;
}

/** Uma linha de "Últimos pagamentos" do Início (cobrança das assinaturas). */
export interface PagamentoResumido {
  id: string;
  cliente: string;
  valor_centavos: number;
  /** pago | pendente | vencido | … (texto da pílula) */
  status: string;
  data: string; // ISO
  href?: string;
}

/** O contexto dos ganchos do Início no visual workspace: o de KPIs mais o período das abas. */
export interface ContextoDoPainel extends ContextoDeKpis {
  periodo: PeriodoDoInicio;
  intervalo: IntervaloDoPeriodo;
}

/**
 * Um número do Início (os KPIs brancos do workspace do ecomflow): o valor atual, o de comparação
 * (o Início calcula a variação) e a série por balde do período (a sparkline). `detalhe` troca a
 * variação por uma frase ("2 atrasadas") quando o número não tem período anterior que faça sentido.
 */
export interface KpiDoPainel {
  id: string;
  /** "Assinantes ativos", "Receita". */
  rotulo: string;
  /** O rótulo ganha o sufixo do período ("Receita · 30D"). */
  doPeriodo?: boolean;
  /** Valor já formatado ("R$ 1.164,00"). */
  valor: string;
  atual?: number;
  anterior?: number | null;
  /** "menos" quando cair é bom (atrasos): inverte a cor da variação. */
  sentido?: "mais" | "menos";
  serie?: number[];
  /** O que a série mostra, para o leitor de tela ("receita por dia"). */
  descricaoDaSerie?: string;
  detalhe?: { texto: string; tom: "erro" | "sucesso" | "neutro" };
  href?: string;
}

/** Um bloco de "Pede atenção" (os "Order issues" do ecomflow): a quantidade e a lista já filtrada. */
export interface ItemDeAtencao {
  id: string;
  rotulo: string;
  /** Uma linha curta embaixo ("prazo vencido"). */
  detalhe: string;
  quantidade: number;
  href: string;
  /** Ícone Lucide em kebab-case. */
  icone: string;
}

/**
 * Manifesto registrado no template: o contrato (com `kpis(ctx)`) mais os ganchos que o Início
 * consome. Todos opcionais; cada função deve engolir o próprio erro (o Início só pula o que falhar).
 */
export interface ModuloDoTemplate extends ManifestoDoModulo {
  /** Itens de "Hoje" (agenda, atividades). */
  hoje?: (ctx: ContextoDeKpis) => Promise<ItemDeHoje[]>;
  /** "Últimos pagamentos" (assinaturas). */
  ultimosPagamentos?: (ctx: ContextoDeKpis, limite: number) => Promise<PagamentoResumido[]>;
  /** Os números do Início no período escolhido (sem ele, o Início usa `kpis`). */
  painel?: (ctx: ContextoDoPainel) => Promise<KpiDoPainel[]>;
  /** Os blocos de "Pede atenção" deste módulo. */
  atencao?: (ctx: ContextoDoPainel) => Promise<ItemDeAtencao[]>;
}

/** Quem está logado, no que importa para permissão. */
export interface QuemPede {
  papel: Papel;
  ativo?: boolean;
  /** Concessões por pessoa (Administração › Permissões): `permissao → concedida`; vencem o padrão do papel. */
  permissoes?: Record<string, boolean>;
}
