import { describe, expect, it } from "vitest";
import { cssDaAparencia, temaPadraoDaAparencia, VARIAVEIS_DA_APARENCIA, variaveisValidas } from "./aparencia";

// A aparência ao vivo (0011): só nomes da lista e valores no formato de cada um entram no CSS.

describe("aparência ao vivo", () => {
  it("cores, medidas e sombras válidas entram, na ordem da lista", () => {
    expect(
      variaveisValidas({
        "--raio": "12px",
        "--primario": "#1d4ed8",
        "--borda": "rgba(255, 255, 255, 0.086)",
        "--sombra-cartao": "0 12px 30px -22px rgba(25, 48, 34, 0.19)",
        "--raio-tile": "20%",
        "--espaco": "1.25rem",
      }),
    ).toEqual([
      ["--primario", "#1d4ed8"],
      ["--borda", "rgba(255, 255, 255, 0.086)"],
      ["--raio", "12px"],
      ["--raio-tile", "20%"],
      ["--espaco", "1.25rem"],
      ["--sombra-cartao", "0 12px 30px -22px rgba(25, 48, 34, 0.19)"],
    ]);
  });

  it("nada fora da lista nem valor que escape do CSS", () => {
    expect(
      variaveisValidas({
        "--primario": "red; } body { display: none",
        "--fundo": "url(https://evil.example/x.png)",
        "--texto": "expression(alert(1))",
        "--raio": "12px; color: red",
        "--fonte-titulos": "Arial",
        "--outra": "#fff",
        "--acento": "</style><script>alert(1)</script>",
        "--sombra-no": "0 0 0 red",
      }),
    ).toEqual([]);
    expect(variaveisValidas(null)).toEqual([]);
    expect(variaveisValidas(["--primario", "#fff"])).toEqual([]);
    expect(VARIAVEIS_DA_APARENCIA).not.toContain("--fonte-titulos");
  });

  it("o CSS: um bloco por modo, mais forte que o do tema.css; vazio sem nada válido", () => {
    const css = cssDaAparencia({ variaveis_claro: { "--primario": "#1d4ed8" }, variaveis_escuro: { "--fundo": "#080b09" }, tema_padrao: "escuro" });
    expect(css).toBe(':root:root:root, [data-tema="claro"][data-tema="claro"][data-tema="claro"]{--primario:#1d4ed8}.dark.dark.dark, [data-tema="escuro"][data-tema="escuro"][data-tema="escuro"]{--fundo:#080b09}');
    expect(cssDaAparencia({ variaveis_claro: { "--x": "1" }, variaveis_escuro: {}, tema_padrao: null })).toBe("");
    expect(cssDaAparencia(null)).toBe("");
    expect(temaPadraoDaAparencia({ variaveis_claro: {}, variaveis_escuro: {}, tema_padrao: "escuro" })).toBe("escuro");
    expect(temaPadraoDaAparencia({ variaveis_claro: {}, variaveis_escuro: {}, tema_padrao: "roxo" })).toBeNull();
  });
});
