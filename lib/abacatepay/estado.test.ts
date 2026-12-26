import { describe, expect, it } from "vitest";
import { descreverEstado, estadoDaIntegracao, modoDeEnsaio, variavel } from "./estado";
import { clienteAbacatePay, origemDoSistema } from "./fabrica";

describe("estadoDaIntegracao · só o prefixo da chave, nunca o valor", () => {
  it("sem nada → ausente, sem webhook, modo real", () => {
    expect(estadoDaIntegracao({})).toEqual({ chave: "ausente", webhook: false, modo: "real", assinaturaHmac: false, prefixo: null });
  });

  it("abc_dev_ → teste; abc_prod_ → producao; prefixo estranho → producao (cautela)", () => {
    expect(estadoDaIntegracao({ ABACATEPAY_API_KEY: "abc_dev_abcdef123456" }).chave).toBe("teste");
    expect(estadoDaIntegracao({ ABACATEPAY_API_KEY: "abc_prod_abcdef123456" }).chave).toBe("producao");
    expect(estadoDaIntegracao({ ABACATEPAY_API_KEY: "sk_outra_coisa" }).chave).toBe("producao");
    expect(estadoDaIntegracao({ ABACATEPAY_API_KEY: "abc_prod_abcdef123456" }).prefixo).toBe("abc_prod");
  });

  it("valores de exemplo contam como ausentes; webhook exige 16+ caracteres", () => {
    expect(variavel("X", { X: "COLE-AQUI" })).toBeNull();
    expect(variavel("X", { X: "abc_dev_xxx" })).toBeNull();
    expect(variavel("X", { X: "  " })).toBeNull();
    expect(variavel("X", { X: " valor " })).toBe("valor");
    expect(estadoDaIntegracao({ ABACATEPAY_WEBHOOK_SEGREDO: "curto" }).webhook).toBe(false);
    expect(estadoDaIntegracao({ ABACATEPAY_WEBHOOK_SEGREDO: "s".repeat(32) }).webhook).toBe(true);
    expect(estadoDaIntegracao({ ABACATEPAY_CHAVE_PUBLICA: "p".repeat(256) }).assinaturaHmac).toBe(true);
  });

  it("ABACATEPAY_MODO=ensaio liga o ensaio e a fábrica devolve o cliente falso", () => {
    expect(modoDeEnsaio({ ABACATEPAY_MODO: "Ensaio " })).toBe(true);
    expect(modoDeEnsaio({ ABACATEPAY_MODO: "real" })).toBe(false);
    const estado = estadoDaIntegracao({ ABACATEPAY_MODO: "ensaio" });
    expect(estado.modo).toBe("ensaio");
    expect(descreverEstado(estado)).toMatch(/ensaio/);
    const ensaio = clienteAbacatePay({ ABACATEPAY_MODO: "ensaio", NEXT_PUBLIC_SITE_URL: "http://localhost:3500/" });
    expect(ensaio?.modo).toBe("ensaio");
    expect(origemDoSistema({ NEXT_PUBLIC_SITE_URL: "http://localhost:3500/" })).toBe("http://localhost:3500");
    expect(origemDoSistema({})).toBe("http://localhost:3500");
    expect(clienteAbacatePay({})).toBeNull();
    expect(clienteAbacatePay({ ABACATEPAY_API_KEY: "abc_dev_123" })?.modo).toBe("real");
  });

  it("descreverEstado escolhe a frase pela situação", () => {
    expect(descreverEstado(estadoDaIntegracao({}))).toMatch(/Sem chave/);
    expect(descreverEstado(estadoDaIntegracao({ ABACATEPAY_API_KEY: "abc_dev_1" }))).toMatch(/teste/);
    expect(descreverEstado(estadoDaIntegracao({ ABACATEPAY_API_KEY: "abc_prod_1" }))).toMatch(/falta o segredo/);
    expect(descreverEstado(estadoDaIntegracao({ ABACATEPAY_API_KEY: "abc_prod_1", ABACATEPAY_WEBHOOK_SEGREDO: "s".repeat(32) }))).toMatch(/Produção: chave e webhook/);
  });
});
