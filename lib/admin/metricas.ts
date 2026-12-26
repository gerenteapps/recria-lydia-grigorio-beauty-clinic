import { z } from "zod";
import { chaveDoDia, diaCivilNoFuso, FUSO_PADRAO } from "@/lib/agenda/fuso";
import type { IntervaloDoPeriodo } from "@/lib/inicio/periodo";
import type { ModuloId } from "@/lib/recria/tipos";
import { moeda } from "@/lib/utils/formatos";

// As métricas da Administração › Visão geral: o jsonb de `metricas_do_sistema(p_de, p_ate)` (0009)
// lido com schema, a série de acessos nos baldes do período (a sparkline) e as linhas de uso por
// módulo. Puro e testável; a página só desenha.

const N = z.coerce.number();

export const MetricasDoSistemaSchema = z.object({
  periodo: z.object({ de: z.string(), ate: z.string() }),
  usuarios: z.object({ total: N, ativos: N, admins: N, membros: N, novos_no_periodo: N, senha_temporaria: N, sem_acesso_30d: N, acessaram_no_periodo: N }),
  acessos: z.object({ total: N, anterior: N, por_dia: z.array(z.object({ dia: z.string(), n: N })) }),
  crm: z.object({ leads_criados: N, ganhos: N, valor_ganho_centavos: N, abertos: N }),
  agenda: z.object({ compromissos: N, faltas: N }),
  atividades: z.object({ criadas: N, concluidas: N, atrasadas: N }),
  automacoes: z.object({ execucoes: N, falhas: N }),
  assinaturas: z.object({ ativas: N, atrasadas: N, novas: N, canceladas: N, mrr_centavos: N, receita_centavos: N }),
  inativos: z.array(z.object({ id: z.string(), nome: z.string(), email: z.string(), ultimo_login_em: z.string().nullable() })),
  ultimos_acessos: z.array(z.object({ nome: z.string(), em: z.string() })),
});
export type MetricasDoSistema = z.infer<typeof MetricasDoSistemaSchema>;

/** O jsonb da RPC como objeto tipado, ou null se vier fora do esperado. */
export function lerMetricas(bruto: unknown): MetricasDoSistema | null {
  const lido = MetricasDoSistemaSchema.safeParse(bruto);
  return lido.success ? lido.data : null;
}

/**
 * Acessos por balde do período, para a sparkline: a RPC agrupa por dia civil de São Paulo
 * ("YYYY-MM-DD"), o mesmo dia dos baldes de 7D/30D/90D. Em "Hoje" os baldes são horas e a RPC não
 * desce a esse grão: devolve vazio (o cartão não desenha a linha).
 */
export function serieDeAcessos(porDia: readonly { dia: string; n: number }[], intervalo: IntervaloDoPeriodo, fuso = FUSO_PADRAO): number[] {
  if (intervalo.periodo === "hoje") return [];
  const porChave = new Map(porDia.map((d) => [d.dia, d.n]));
  return intervalo.baldes.map((b) => porChave.get(chaveDoDia(diaCivilNoFuso(b.inicio, fuso))) ?? 0);
}

export interface NumeroDoModulo {
  rotulo: string;
  valor: string;
  /** Pinta quando o número pede atenção (faltas, falhas, atrasos). */
  tom?: "erro" | "sucesso";
}

export interface LinhaDoModulo {
  id: ModuloId;
  nome: string;
  icone: string;
  href: string;
  numeros: NumeroDoModulo[];
}

const n = (v: number) => v.toLocaleString("pt-BR");
const alerta = (v: number): "erro" | undefined => (v > 0 ? "erro" : undefined);

/** Uma linha por módulo ligado, com os números do período (os que não têm período dizem "agora"). */
export function linhasDosModulos(m: MetricasDoSistema, ligados: readonly ModuloId[]): LinhaDoModulo[] {
  const linhas: LinhaDoModulo[] = [];
  const tem = (id: ModuloId) => ligados.includes(id);
  if (tem("crm")) {
    linhas.push({
      id: "crm",
      nome: "CRM",
      icone: "kanban",
      href: "/crm",
      numeros: [
        { rotulo: "Leads criados", valor: n(m.crm.leads_criados) },
        { rotulo: "Ganhos", valor: n(m.crm.ganhos) },
        { rotulo: "Valor ganho", valor: moeda(m.crm.valor_ganho_centavos, { semCentavos: true }) },
        { rotulo: "Abertos agora", valor: n(m.crm.abertos) },
      ],
    });
  }
  if (tem("agenda")) {
    linhas.push({
      id: "agenda",
      nome: "Agenda",
      icone: "calendar",
      href: "/agenda",
      numeros: [
        { rotulo: "Compromissos", valor: n(m.agenda.compromissos) },
        { rotulo: "Faltas", valor: n(m.agenda.faltas), tom: alerta(m.agenda.faltas) },
      ],
    });
  }
  if (tem("atividades")) {
    linhas.push({
      id: "atividades",
      nome: "Atividades",
      icone: "square-check-big",
      href: "/atividades",
      numeros: [
        { rotulo: "Criadas", valor: n(m.atividades.criadas) },
        { rotulo: "Concluídas", valor: n(m.atividades.concluidas) },
        { rotulo: "Atrasadas agora", valor: n(m.atividades.atrasadas), tom: alerta(m.atividades.atrasadas) },
      ],
    });
  }
  if (tem("automacoes")) {
    linhas.push({
      id: "automacoes",
      nome: "Automações",
      icone: "workflow",
      href: "/automacoes",
      numeros: [
        { rotulo: "Execuções", valor: n(m.automacoes.execucoes) },
        { rotulo: "Falhas", valor: n(m.automacoes.falhas), tom: alerta(m.automacoes.falhas) },
      ],
    });
  }
  if (tem("assinaturas")) {
    linhas.push({
      id: "assinaturas",
      nome: "Assinaturas",
      icone: "credit-card",
      href: "/assinaturas",
      numeros: [
        { rotulo: "MRR agora", valor: moeda(m.assinaturas.mrr_centavos, { semCentavos: true }) },
        { rotulo: "Receita", valor: moeda(m.assinaturas.receita_centavos, { semCentavos: true }) },
        { rotulo: "Ativas agora", valor: n(m.assinaturas.ativas) },
        { rotulo: "Novas", valor: n(m.assinaturas.novas) },
        { rotulo: "Canceladas", valor: n(m.assinaturas.canceladas), tom: alerta(m.assinaturas.canceladas) },
        { rotulo: "Atrasadas agora", valor: n(m.assinaturas.atrasadas), tom: alerta(m.assinaturas.atrasadas) },
      ],
    });
  }
  return linhas;
}
