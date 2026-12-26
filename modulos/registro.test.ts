import { describe, expect, it } from "vitest";
import type { ConfigDoSistema } from "@/lib/recria/tipos";
import { MANIFESTOS, itensVisiveis, modulosHabilitados, painelDoInicio, pode, registrarModulo } from "./registro";
import { intervaloDoPeriodo } from "@/lib/inicio/periodo";
import type { ContextoDoPainel, ModuloDoTemplate } from "./tipos";

const base = (id: ModuloDoTemplate["id"], ordem: number, extra: Partial<ModuloDoTemplate> = {}): ModuloDoTemplate => ({
  id,
  nome: id,
  descricao: id,
  icone: "home",
  rota_base: `/${id}`,
  ordem,
  itens_de_menu: [],
  permissoes: {},
  depende_de: [],
  migrations: [],
  ...extra,
});

const AGORA = new Date("2026-12-05T12:00:00Z");
const ctx: ContextoDoPainel = { empresaId: "e", usuarioId: "u", agora: AGORA, supabase: {}, periodo: "30d", intervalo: intervaloDoPeriodo("30d", AGORA) };

describe("registro dos módulos", () => {
  it("o CRM se registra sozinho (registro importa modulos/todos)", () => {
    expect(MANIFESTOS.get("crm")?.rota_base).toBe("/crm");
  });

  it("pode(): permissão declarada vale por papel; não declarada é só admin; desligado ou inativo nega", () => {
    const membro = { papel: "membro" as const };
    expect(pode(membro, "crm.lead.escrever")).toBe(true);
    expect(pode(membro, "crm.lead.apagar")).toBe(false);
    expect(pode({ papel: "admin" }, "crm.lead.apagar")).toBe(true);
    expect(pode(membro, "crm.coisa.nova")).toBe(false);
    expect(pode({ papel: "admin" }, "crm.coisa.nova")).toBe(true);
    expect(pode({ papel: "admin", ativo: false }, "crm.lead.ler")).toBe(false);
    expect(pode(null, "crm.lead.ler")).toBe(false);
  });

  it("pode(): a concessão por pessoa vence o padrão do papel (libera e retira); admin ignora concessões; itensVisiveis segue a permissão do item", () => {
    const liberado = { papel: "membro" as const, permissoes: { "crm.lead.apagar": true, "crm.funil.gerenciar": true } };
    expect(pode(liberado, "crm.lead.apagar")).toBe(true);
    expect(pode(liberado, "crm.lead.escrever")).toBe(true); // padrão do membro continua
    const retirado = { papel: "membro" as const, permissoes: { "crm.lead.escrever": false } };
    expect(pode(retirado, "crm.lead.escrever")).toBe(false);
    expect(pode(retirado, "crm.lead.ler")).toBe(true);
    expect(pode({ papel: "admin", permissoes: { "crm.lead.apagar": false } }, "crm.lead.apagar")).toBe(true);
    expect(pode({ papel: "membro", ativo: false, permissoes: { "crm.lead.apagar": true } }, "crm.lead.apagar")).toBe(false);

    const crm = MANIFESTOS.get("crm")!;
    const hrefs = (quem: Parameters<typeof itensVisiveis>[1]) => itensVisiveis(crm, quem).map((i) => i.href);
    expect(hrefs({ papel: "membro" })).toEqual(["/crm", "/crm/leads", "/crm/conversas"]);
    expect(hrefs(liberado)).toEqual(["/crm", "/crm/leads", "/crm/conversas", "/crm/funis"]);
    expect(hrefs({ papel: "admin" })).toEqual(["/crm", "/crm/leads", "/crm/conversas", "/crm/funis"]);
  });

  it("modulosHabilitados segue o config, a ordem e as dependências", () => {
    registrarModulo(base("agenda", 20));
    registrarModulo(base("automacoes", 40, { depende_de: ["agenda"] }));
    const config = { modulos: ["crm", "automacoes"] } as unknown as ConfigDoSistema;
    expect(modulosHabilitados(config).map((m) => m.id)).toEqual(["crm"]);
    const comAgenda = { modulos: ["automacoes", "agenda", "crm"] } as unknown as ConfigDoSistema;
    expect(modulosHabilitados(comAgenda).map((m) => m.id)).toEqual(["crm", "agenda", "automacoes"]);
  });

  it("painelDoInicio junta os números na ordem do brief (4), usa `painel` ou cai em `kpis`, engole erro e ordena hoje, pagamentos e atenção", async () => {
    registrarModulo(
      base("crm", 10, {
        kpis: async () => [
          { id: "crm.ganhos_no_mes", rotulo: "Ganhos no mês", valor: "R$ 0" },
          { id: "crm.negocios_abertos", rotulo: "Negócios abertos", valor: "7" },
        ],
        atencao: async () => [{ id: "crm.sem_resposta", rotulo: "Leads sem resposta", detalhe: "parados", quantidade: 2, href: "/crm/leads?parados=1", icone: "message-square" }],
      }),
    );
    registrarModulo(
      base("atividades", 30, {
        kpis: async () => [{ id: "atividades.hoje", rotulo: "Tarefas de hoje", valor: "3", variacao: "1 atrasada" }],
        hoje: async () => [{ id: "t1", modulo: "atividades", hora: "14:00", titulo: "Ligar" }],
        atencao: async () => [{ id: "atividades.atrasadas", rotulo: "Tarefas atrasadas", detalhe: "prazo vencido", quantidade: 1, href: "/atividades#atrasadas", icone: "clock" }],
      }),
    );
    registrarModulo(base("agenda", 20, { kpis: async () => Promise.reject(new Error("caiu")), hoje: async () => [{ id: "c1", modulo: "agenda", hora: "09:00", titulo: "Consulta" }], atencao: async () => Promise.reject(new Error("caiu")) }));
    registrarModulo(
      base("assinaturas", 50, {
        kpis: async () => [{ id: "assinaturas.receita_do_mes", rotulo: "Receita do mês", valor: "R$ 97" }],
        painel: async (c) => [
          { id: "assinaturas.receita", rotulo: "Receita", doPeriodo: true, valor: "R$ 97,00", atual: 9700, anterior: 0, serie: c.intervalo.baldes.map(() => 0) },
          { id: "assinaturas.ativos", rotulo: "Assinantes ativos", valor: "1", atual: 1, anterior: 1 },
        ],
        ultimosPagamentos: async () => [
          { id: "p1", cliente: "Ana", valor_centavos: 9700, status: "paga", data: "2026-12-01T10:00:00Z" },
          { id: "p2", cliente: "Bia", valor_centavos: 9700, status: "paga", data: "2026-12-04T10:00:00Z" },
        ],
      }),
    );
    const config = { modulos: ["crm", "agenda", "atividades", "assinaturas"] } as unknown as ConfigDoSistema;
    const painel = await painelDoInicio(ctx, config);
    expect(painel.kpis.map((k) => k.rotulo)).toEqual(["Assinantes ativos", "Receita", "Negócios abertos", "Tarefas de hoje"]);
    expect(painel.kpis[1]!.serie).toHaveLength(30);
    expect(painel.kpis[3]!.detalhe).toEqual({ texto: "1 atrasada", tom: "neutro" }); // o `kpis` do contrato vira detalhe
    expect(painel.hoje.map((i) => i.titulo)).toEqual(["Consulta", "Ligar"]);
    expect(painel.pagamentos.map((p) => p.cliente)).toEqual(["Bia", "Ana"]);
    expect(painel.atencao.map((a) => a.id)).toEqual(["atividades.atrasadas", "crm.sem_resposta"]);
    expect(painel.temHoje && painel.temPagamentos).toBe(true);

    const soCrm = await painelDoInicio(ctx, { modulos: ["crm"] } as unknown as ConfigDoSistema);
    expect(soCrm.kpis.map((k) => k.id)).toEqual(["crm.negocios_abertos", "crm.ganhos_no_mes"]);
    expect(soCrm.temPagamentos).toBe(false);
  });
});
