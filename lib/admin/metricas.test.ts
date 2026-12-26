import { describe, expect, it } from "vitest";
import { intervaloDoPeriodo } from "@/lib/inicio/periodo";
import { moeda } from "@/lib/utils/formatos";
import { lerMetricas, linhasDosModulos, serieDeAcessos, type MetricasDoSistema } from "./metricas";

const AGORA = new Date("2026-12-08T15:00:00-03:00");

const METRICAS: MetricasDoSistema = {
  periodo: { de: "2026-12-02T03:00:00+00:00", ate: "2026-12-08T18:00:00+00:00" },
  usuarios: { total: 4, ativos: 3, admins: 1, membros: 2, novos_no_periodo: 1, senha_temporaria: 1, sem_acesso_30d: 1, acessaram_no_periodo: 2 },
  acessos: { total: 5, anterior: 2, por_dia: [{ dia: "2026-12-02", n: 2 }, { dia: "2026-12-08", n: 3 }] },
  crm: { leads_criados: 7, ganhos: 2, valor_ganho_centavos: 150000, abertos: 5 },
  agenda: { compromissos: 4, faltas: 1 },
  atividades: { criadas: 6, concluidas: 4, atrasadas: 0 },
  automacoes: { execucoes: 12, falhas: 0 },
  assinaturas: { ativas: 3, atrasadas: 1, novas: 1, canceladas: 0, mrr_centavos: 29100, receita_centavos: 19400 },
  inativos: [{ id: "u1", nome: "Bia", email: "bia@exemplo.com", ultimo_login_em: null }],
  ultimos_acessos: [{ nome: "Ana", em: "2026-12-08T17:00:00+00:00" }],
};

describe("métricas da Administração", () => {
  it("lerMetricas aceita o jsonb da RPC (números como texto também) e recusa o que vier fora do esquema", () => {
    const bruto = JSON.parse(JSON.stringify(METRICAS)) as Record<string, unknown>;
    (bruto.usuarios as Record<string, unknown>).total = "4";
    expect(lerMetricas(bruto)?.usuarios.total).toBe(4);
    expect(lerMetricas({ usuarios: {} })).toBeNull();
    expect(lerMetricas(null)).toBeNull();
  });

  it("serieDeAcessos põe cada dia civil de São Paulo no balde certo e zera os outros; em Hoje não há série", () => {
    const sete = intervaloDoPeriodo("7d", AGORA);
    const serie = serieDeAcessos(METRICAS.acessos.por_dia, sete);
    expect(serie).toHaveLength(7);
    expect(serie[0]).toBe(2); // 02/12 é o primeiro dos 7 dias
    expect(serie[6]).toBe(3); // 08/12, hoje
    expect(serie.slice(1, 6)).toEqual([0, 0, 0, 0, 0]);
    expect(serieDeAcessos(METRICAS.acessos.por_dia, intervaloDoPeriodo("hoje", AGORA))).toEqual([]);
  });

  it("linhasDosModulos só traz os módulos ligados, na ordem do menu, com dinheiro formatado e alerta nos números que pedem atenção", () => {
    const linhas = linhasDosModulos(METRICAS, ["assinaturas", "crm", "agenda"]);
    expect(linhas.map((l) => l.id)).toEqual(["crm", "agenda", "assinaturas"]);
    const crm = linhas[0]!;
    expect(crm.numeros.find((x) => x.rotulo === "Valor ganho")?.valor).toBe(moeda(150000, { semCentavos: true }));
    const agenda = linhas[1]!;
    expect(agenda.numeros.find((x) => x.rotulo === "Faltas")).toEqual({ rotulo: "Faltas", valor: "1", tom: "erro" });
    const assinaturas = linhas[2]!;
    expect(assinaturas.numeros.find((x) => x.rotulo === "MRR agora")?.valor).toBe(moeda(29100, { semCentavos: true }));
    expect(assinaturas.numeros.find((x) => x.rotulo === "Canceladas")?.tom).toBeUndefined();
    expect(linhasDosModulos(METRICAS, [])).toEqual([]);
  });
});
