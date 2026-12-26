import { describe, expect, it } from "vitest";
import { descricaoDaNoite, iniciaisDaMarca, temLogoEmArquivo } from "./marca";

describe("iniciaisDaMarca", () => {
  // a mesma tabela de packages/gerador (iniciais do favicon): as letras da tela e da aba são iguais
  it.each([
    ["Clínica Bem Viver", "CV"],
    ["Bem Viver", "BV"],
    ["Loja", "LO"],
    ["Estúdio Alma Pilates", "EP"],
    ["A Loja", "AL"],
    ["  ", "R"],
    ["Ação & Cia.", "AC"],
  ])("%s → %s", (nome, letras) => {
    expect(iniciaisDaMarca(nome)).toBe(letras);
  });
});

describe("logo do config", () => {
  it("sabe quando há logo em arquivo e descreve a noite", () => {
    expect(temLogoEmArquivo({ modo: "texto", texto: "Bem Viver" })).toBe(false);
    expect(temLogoEmArquivo({ modo: "arquivo" })).toBe(false);
    expect(descricaoDaNoite({ modo: "arquivo", caminho: "/logo.svg", caminho_escuro: "/logo-escuro.svg" })).toMatch(/versão própria/);
    expect(descricaoDaNoite({ modo: "arquivo", caminho: "/logo.svg", sem_escuro: "branca" })).toMatch(/branco/);
    expect(descricaoDaNoite({ modo: "arquivo", caminho: "/logo.svg" })).toMatch(/placa clara/);
  });
});
