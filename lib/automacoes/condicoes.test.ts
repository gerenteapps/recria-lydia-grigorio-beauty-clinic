import { describe, expect, it } from "vitest";
import { avaliarCondicoes, condicaoBate, fraseDaCondicao } from "./condicoes";
import type { Lead } from "./tipos";

const lead: Lead = {
  id: "lead",
  empresa_id: "emp",
  nome: "Maria Souza",
  telefone: "5534999990001",
  email: null,
  funil_id: "funil-1",
  etapa_id: "etapa-1",
  responsavel_id: "ana",
  origem: "Site",
  status: "ativo",
  valor_estimado_centavos: 150050,
  etiquetas: ["Quente", "indicação"],
  etapa_desde: null,
  criado_em: null,
};

describe("os 7 operadores", () => {
  it("igual e diferente (sem acento e sem caixa)", () => {
    expect(condicaoBate({ campo: "origem", op: "igual", valor: "site" }, lead)).toBe(true);
    expect(condicaoBate({ campo: "origem", op: "igual", valor: "anuncio" }, lead)).toBe(false);
    expect(condicaoBate({ campo: "origem", op: "diferente", valor: "anuncio" }, lead)).toBe(true);
    expect(condicaoBate({ campo: "status", op: "igual", valor: "ATIVO" }, lead)).toBe(true);
    expect(condicaoBate({ campo: "responsavel_id", op: "igual", valor: "ana" }, lead)).toBe(true);
  });
  it("contem em texto e em etiquetas", () => {
    expect(condicaoBate({ campo: "origem", op: "contem", valor: "si" }, lead)).toBe(true);
    expect(condicaoBate({ campo: "etiquetas", op: "contem", valor: "quente" }, lead)).toBe(true);
    expect(condicaoBate({ campo: "etiquetas", op: "contem", valor: "indicacao" }, lead)).toBe(true);
    expect(condicaoBate({ campo: "etiquetas", op: "contem", valor: "frio" }, lead)).toBe(false);
  });
  it("maior e menor no valor estimado: a condição é em reais, o lead em centavos", () => {
    expect(condicaoBate({ campo: "valor_estimado_centavos", op: "maior", valor: 1000 }, lead)).toBe(true);
    expect(condicaoBate({ campo: "valor_estimado_centavos", op: "maior", valor: "1.500,50" }, lead)).toBe(false);
    expect(condicaoBate({ campo: "valor_estimado_centavos", op: "igual", valor: "1500,50" }, lead)).toBe(true);
    expect(condicaoBate({ campo: "valor_estimado_centavos", op: "menor", valor: 2000 }, lead)).toBe(true);
    expect(condicaoBate({ campo: "valor_estimado_centavos", op: "maior", valor: 10 }, { ...lead, valor_estimado_centavos: null })).toBe(false);
  });
  it("vazio e preenchido", () => {
    expect(condicaoBate({ campo: "email", op: "vazio" } as never, lead)).toBe(true);
    expect(condicaoBate({ campo: "responsavel_id", op: "preenchido" }, lead)).toBe(true);
    expect(condicaoBate({ campo: "responsavel_id", op: "vazio" }, { ...lead, responsavel_id: null })).toBe(true);
    expect(condicaoBate({ campo: "etiquetas", op: "vazio" }, { ...lead, etiquetas: [] })).toBe(true);
    expect(condicaoBate({ campo: "etiquetas", op: "preenchido" }, lead)).toBe(true);
  });
});

describe("avaliarCondicoes", () => {
  it("and exige todas; or aceita uma; sem itens passa; devolve quais falharam", () => {
    const a = { campo: "origem", op: "igual", valor: "site" } as const;
    const b = { campo: "status", op: "igual", valor: "ganho" } as const;
    expect(avaliarCondicoes({ op: "and", items: [a, b] }, lead)).toEqual({ ok: false, falharam: [1] });
    expect(avaliarCondicoes({ op: "or", items: [a, b] }, lead)).toEqual({ ok: true, falharam: [1] });
    expect(avaliarCondicoes({ op: "and", items: [] }, lead)).toEqual({ ok: true, falharam: [] });
    expect(avaliarCondicoes(null, lead).ok).toBe(true);
  });
  it("frase legível com nomes", () => {
    expect(fraseDaCondicao({ campo: "origem", op: "igual", valor: "site" })).toBe("Origem é site");
    expect(fraseDaCondicao({ campo: "responsavel_id", op: "diferente", valor: "ana" }, { usuarios: new Map([["ana", "Ana Lima"]]) })).toBe("Responsável não é Ana Lima");
    expect(fraseDaCondicao({ campo: "valor_estimado_centavos", op: "maior", valor: 1500 })).toMatch(/^Valor estimado \(R\$\) é maior que R\$\s1\.500,00$/);
    expect(fraseDaCondicao({ campo: "etiquetas", op: "vazio" })).toBe("Etiquetas está vazio");
  });
});
