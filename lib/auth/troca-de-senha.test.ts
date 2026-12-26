import { describe, expect, it } from "vitest";
import { liberadoNaTroca, pedeTrocaDeSenha, URL_DA_TROCA_DE_SENHA } from "./troca-de-senha";

describe("troca obrigatória da senha temporária", () => {
  it("pedeTrocaDeSenha só com app_metadata.senha_temporaria === true", () => {
    expect(pedeTrocaDeSenha({ app_metadata: { senha_temporaria: true } })).toBe(true);
    expect(pedeTrocaDeSenha({ app_metadata: { senha_temporaria: false } })).toBe(false);
    expect(pedeTrocaDeSenha({ app_metadata: { senha_temporaria: "true" } })).toBe(false);
    expect(pedeTrocaDeSenha({ app_metadata: null })).toBe(false);
    expect(pedeTrocaDeSenha({})).toBe(false);
    expect(pedeTrocaDeSenha(null)).toBe(false);
  });

  it("liberadoNaTroca: Minha conta e /auth/*; o resto volta para a troca", () => {
    expect(liberadoNaTroca("/configuracoes/conta")).toBe(true);
    expect(liberadoNaTroca("/auth/sair")).toBe(true);
    expect(liberadoNaTroca("/")).toBe(false);
    expect(liberadoNaTroca("/configuracoes")).toBe(false);
    expect(liberadoNaTroca("/configuracoes/contas")).toBe(false);
    expect(liberadoNaTroca("/crm")).toBe(false);
    expect(URL_DA_TROCA_DE_SENHA).toBe("/configuracoes/conta?redefinir=1&primeiro=1");
  });
});
