import { describe, expect, it } from "vitest";
import { centavosDoTexto, comArtigo, duracaoDesde, iniciais, moeda, plural, primeiroNome, saudacao, telefoneBonito, telefoneLimpo, tempoRelativo } from "./formatos";

describe("formatos", () => {
  it("iniciais", () => {
    expect(iniciais("Mariana Lopes")).toBe("ML");
    expect(iniciais("  ana ")).toBe("A");
    expect(iniciais("")).toBe("?");
  });

  it("moeda em reais", () => {
    expect(moeda(970000).replace(/\s/g, " ")).toBe("R$ 9.700,00");
    expect(moeda(9700, { semCentavos: true }).replace(/\s/g, " ")).toBe("R$ 97");
  });

  it("centavosDoTexto aceita vírgula, ponto e símbolo; rejeita negativo", () => {
    expect(centavosDoTexto("R$ 1.234,56")).toBe(123456);
    expect(centavosDoTexto("1234.56")).toBe(123456);
    expect(centavosDoTexto("97")).toBe(9700);
    expect(centavosDoTexto("")).toBe(0);
    expect(centavosDoTexto("-5")).toBeNull();
  });

  it("telefone: limpa para +55 e mostra bonito", () => {
    expect(telefoneLimpo("(11) 98888-0001")).toBe("+5511988880001");
    expect(telefoneLimpo("+1 415 555 0100")).toBe("+14155550100");
    expect(telefoneLimpo("123")).toBeNull();
    expect(telefoneBonito("+5511988880001")).toBe("(11) 98888-0001");
  });

  it("tempo relativo e duração", () => {
    const agora = new Date("2026-12-05T12:00:00Z");
    expect(tempoRelativo("2026-12-05T11:59:50Z", agora)).toBe("agora");
    expect(tempoRelativo("2026-12-05T11:30:00Z", agora)).toBe("há 30 min");
    expect(tempoRelativo("2026-12-02T12:00:00Z", agora)).toBe("há 3 dias");
    expect(duracaoDesde("2026-12-04T12:00:00Z", agora)).toBe("1 dia");
  });

  it("saudação pela hora de São Paulo", () => {
    expect(saudacao(new Date("2026-12-05T12:00:00Z"))).toBe("Bom dia"); // 09:00 em SP
    expect(saudacao(new Date("2026-12-05T18:00:00Z"))).toBe("Boa tarde"); // 15:00
    expect(saudacao(new Date("2026-12-05T23:00:00Z"))).toBe("Boa noite"); // 20:00
  });

  it("primeiro nome e plural", () => {
    expect(primeiroNome("Ana Maria Souza")).toBe("Ana");
    expect(plural(1, "lead", "leads")).toBe("1 lead");
    expect(plural(3, "lead", "leads")).toBe("3 leads");
  });
  it("comArtigo: a Clínica, o Estúdio e sem artigo quando não dá para saber", () => {
    expect(comArtigo("Clínica Bem Viver")).toBe("a Clínica Bem Viver");
    expect(comArtigo("Estúdio Pilates Sol")).toBe("o Estúdio Pilates Sol");
    expect(comArtigo("Bem Viver")).toBe("Bem Viver");
  });
});
