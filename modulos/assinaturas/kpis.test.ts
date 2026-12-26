import { describe, expect, it } from "vitest";
import { inicioDoMes, kpisDeAssinaturas, ultimosPagamentosDeAssinaturas } from "./kpis";
import { mensalEquivalente, precoDoPlano } from "./status";

// Ganchos do Início (D-013) com um cliente falso no contexto: v_mrr e cobranca.

function supabaseFalso(tabelas: Record<string, unknown>, filtros: string[] = []) {
  return {
    from(tabela: string) {
      const consulta: Record<string, unknown> = {};
      for (const m of ["select", "eq", "gte", "order", "limit"]) {
        consulta[m] = (...args: unknown[]) => {
          filtros.push(`${tabela}.${m}(${args.map(String).join(",")})`);
          return consulta;
        };
      }
      consulta.maybeSingle = () => Promise.resolve({ data: tabelas[tabela] ?? null, error: null });
      consulta.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: tabelas[tabela] ?? [], error: null }).then(ok);
      return consulta;
    },
  };
}

const ctx = (supabase: unknown) => ({ empresaId: "e", usuarioId: "u", agora: new Date("2026-12-15T15:00:00Z"), supabase });

describe("kpis do módulo Assinaturas", () => {
  it("inicioDoMes é meia-noite do dia 1 em São Paulo (03:00 UTC)", () => {
    expect(inicioDoMes(new Date("2026-12-15T15:00:00Z"))).toBe("2026-12-01T03:00:00.000Z");
    // 01/01 01:00 em SP (04:00 UTC) já é janeiro; 31/12 23:00 em SP (02:00 UTC de 01/01) ainda é dezembro
    expect(inicioDoMes(new Date("2027-01-01T04:00:00Z"))).toBe("2027-01-01T03:00:00.000Z");
    expect(inicioDoMes(new Date("2027-01-01T02:00:00Z"))).toBe("2026-12-01T03:00:00.000Z");
  });

  it("Assinantes ativos e Receita do mês (com o MRR na variação)", async () => {
    const filtros: string[] = [];
    const supabase = supabaseFalso(
      {
        v_mrr: { assinantes_ativos: 3, assinantes_atrasados: 1, assinantes_pendentes: 2, mrr_centavos: 19700 },
        cobranca: [{ valor_centavos: 9700 }, { valor_centavos: 120000 }],
      },
      filtros,
    );
    const kpis = await kpisDeAssinaturas(ctx(supabase));
    expect(kpis.map((k) => k.rotulo)).toEqual(["Assinantes ativos", "Receita do mês"]);
    expect(kpis[0]).toMatchObject({ valor: "3", variacao: "1 em atraso", href: "/assinaturas" });
    expect(kpis[1]?.valor.replace(/\s/g, " ")).toBe("R$ 1.297,00");
    expect(kpis[1]?.variacao?.replace(/\s/g, " ")).toBe("MRR R$ 197");
    expect(filtros).toContain("cobranca.eq(status,paga)");
    expect(filtros).toContain("cobranca.gte(paga_em,2026-12-01T03:00:00.000Z)");
  });

  it("erro no banco não derruba o Início: devolve traços", async () => {
    const quebrado = { from: () => ({ select: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: { message: "fora" } }) }) }) };
    const kpis = await kpisDeAssinaturas(ctx(quebrado));
    expect(kpis.map((k) => k.valor)).toEqual(["–", "–"]);
  });

  it("últimos pagamentos com o nome do cliente e o rótulo do status", async () => {
    const supabase = supabaseFalso({
      cobranca: [{ id: "c1", valor_centavos: 9700, status: "paga", paga_em: "2026-12-10T10:00:00Z", criado_em: "2026-12-10T09:59:00Z", cliente: { nome: "Ana" } }],
    });
    expect(await ultimosPagamentosDeAssinaturas(ctx(supabase), 5)).toEqual([
      { id: "c1", cliente: "Ana", valor_centavos: 9700, status: "Paga", data: "2026-12-10T10:00:00Z", href: "/assinaturas/cobrancas" },
    ]);
  });

  it("preço e mensal equivalente (anual ÷ 12, como a v_mrr)", () => {
    expect(precoDoPlano({ preco_centavos: 9700, periodicidade: "mensal" }).replace(/\s/g, " ")).toBe("R$ 97,00 por mês");
    expect(mensalEquivalente({ preco_centavos: 120000, periodicidade: "anual" })).toBe(10000);
  });
});
