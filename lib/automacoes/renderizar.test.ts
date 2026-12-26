import { describe, expect, it } from "vitest";
import { alertasDeVariaveis, emReais, exemplosDasVariaveis, montarVariaveis, renderizar, telefoneBonito, tempoDesde, variaveisDesconhecidas } from "./renderizar";
import type { Lead } from "./tipos";

const lead: Lead = {
  id: "11111111-1111-4111-8111-111111111111",
  empresa_id: "emp",
  nome: "Maria Souza",
  telefone: "5534999990001",
  email: "maria@exemplo.com",
  funil_id: "f",
  etapa_id: "e",
  responsavel_id: "ana",
  origem: "site",
  status: "ativo",
  valor_estimado_centavos: 500000,
  etiquetas: [],
  etapa_desde: "2026-12-02T15:00:00.000Z",
  criado_em: "2026-10-27T17:32:00.000Z",
};

describe("renderizar", () => {
  it("troca {{lead.nome}} e companhia; ignora espaços dentro das chaves; mantém a desconhecida", () => {
    const vars = { "lead.nome": "Maria Souza", "etapa.nome": "Proposta" };
    expect(renderizar("Olá {{lead.nome}}, você está em {{ etapa.nome }}", vars)).toBe("Olá Maria Souza, você está em Proposta");
    expect(renderizar("{{nao.existe}} fica", vars)).toBe("{{nao.existe}} fica");
    expect(renderizar(null, vars)).toBe("");
  });
  it("variável conhecida e vazia some sem deixar vírgula nem parêntese sobrando", () => {
    const vars = { "lead.nome": "Maria", "responsavel.nome": "", "lead.telefone": "" };
    expect(renderizar("Ligar para {{lead.nome}} ({{lead.telefone}}), responsável: {{responsavel.nome}}", vars)).toBe("Ligar para Maria, responsável");
    expect(renderizar("{{responsavel.nome}}, cobre {{lead.nome}}", vars)).toBe("cobre Maria");
  });
});

describe("montarVariaveis", () => {
  it("monta o mapa plano do lead, da etapa, do responsável e do gatilho; o que não se aplica vira vazio", () => {
    const vars = montarVariaveis({
      lead,
      etapa: { nome: "Proposta" },
      funil: { nome: "Comercial" },
      responsavel: { nome: "Ana Lima", email: "ana@exemplo.com" },
      evento: { id: 1, tipo: "lead_alterado", ator: "usuario", ator_usuario_id: null, ocorrido_em: null, profundidade: 0, origem_automacao_id: null, dados: { mudou: ["coluna"], etapa: { de_nome: "Contato", para_nome: "Proposta" } } },
      automacao: { nome: "Proposta enviada" },
      empresa: { nome: "Clínica Sorriso" },
      siteUrl: "https://meu.sistema.app/",
      agora: new Date("2026-12-05T18:05:00.000Z"),
    });
    expect(vars["lead.nome"]).toBe("Maria Souza");
    expect(vars["lead.primeiro_nome"]).toBe("Maria");
    expect(vars["lead.telefone"]).toBe("(34) 99999-0001");
    expect(vars["lead.valor_estimado"]).toMatch(/^R\$\s5\.000,00$/);
    expect(vars["lead.link"]).toBe("https://meu.sistema.app/crm/leads/11111111-1111-4111-8111-111111111111");
    expect(vars["lead.criado_em"]).toBe("27/10/2026 14:32");
    expect(vars["etapa.nome"]).toBe("Proposta");
    expect(vars["funil.nome"]).toBe("Comercial");
    expect(vars["responsavel.primeiro_nome"]).toBe("Ana");
    expect(vars["gatilho.de_etapa"]).toBe("Contato");
    expect(vars["gatilho.para_etapa"]).toBe("Proposta");
    expect(vars["gatilho.tempo_parado"]).toBe("");
    expect(vars["agendamento.data"]).toBe("");
    expect(vars["empresa.nome"]).toBe("Clínica Sorriso");
    expect(vars.hoje).toBe("05/12/2026");
    expect(vars.agora).toBe("15:05");
  });
  it("parado e agendamento preenchem as suas", () => {
    const parado = montarVariaveis({ lead, evento: { id: 1, tipo: "parado_na_coluna", ator: "sistema", ator_usuario_id: null, ocorrido_em: null, profundidade: 0, origem_automacao_id: null, dados: { etapa_desde: "2026-12-02T15:00:00.000Z" } }, agora: new Date("2026-12-05T15:30:00.000Z") });
    expect(parado["gatilho.tempo_parado"]).toBe("3 dias");
    const ag = montarVariaveis({ lead, evento: { id: 1, tipo: "agendamento", ator: "usuario", ator_usuario_id: null, ocorrido_em: null, profundidade: 0, origem_automacao_id: null, dados: { evento: "marcado", inicio_em: "2026-12-06T17:30:00.000Z", titulo: "Avaliação" } } });
    expect(ag["agendamento.data"]).toBe("06/12/2026");
    expect(ag["agendamento.hora"]).toBe("14:30");
    expect(ag["agendamento.titulo"]).toBe("Avaliação");
  });
});

describe("ajudantes", () => {
  it("telefone, reais, tempo desde, exemplos e alertas", () => {
    expect(telefoneBonito("34999990001")).toBe("(34) 99999-0001");
    expect(telefoneBonito("3432220001")).toBe("(34) 3222-0001");
    expect(telefoneBonito(null)).toBe("");
    expect(emReais(123456)).toMatch(/^R\$\s1\.234,56$/);
    expect(emReais(null)).toBe("");
    expect(tempoDesde("2026-12-05T10:00:00.000Z", new Date("2026-12-05T10:40:00.000Z"))).toBe("40 minutos");
    expect(tempoDesde("2026-12-05T10:00:00.000Z", new Date("2026-12-05T15:00:00.000Z"))).toBe("5 horas");
    expect(exemplosDasVariaveis("lead_criado")["lead.nome"]).toBe("Maria Souza");
    expect(exemplosDasVariaveis("lead_criado")["gatilho.tempo_parado"]).toBeUndefined();
    expect(variaveisDesconhecidas("{{lead.nome}} {{venda.valor}}", "lead_criado")).toEqual(["venda.valor"]);
    expect(alertasDeVariaveis("Oi {{lead.nome}} {{responsavel.nome}} {{x}}", { "lead.nome": "Maria", "responsavel.nome": "" }, "lead_criado")).toEqual([
      "Variável desconhecida: {{x}} (sai como está escrita).",
      "Sem valor para este lead: {{responsavel.nome}}.",
    ]);
  });
});
