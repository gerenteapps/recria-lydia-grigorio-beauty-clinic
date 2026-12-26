import { describe, expect, it } from "vitest";
import { assinarCorpo, hashDoCorpo, segredoIgual, verificarAssinatura } from "./assinatura";

const CHAVE = "k".repeat(256); // a chave pública da AbacatePay tem 256 caracteres
const corpo = JSON.stringify({ id: "log_1", event: "subscription.completed", data: {} });

describe("assinatura do webhook (HMAC-SHA256 em base64 com a chave pública)", () => {
  it("assina e verifica o mesmo corpo cru", () => {
    const assinatura = assinarCorpo(corpo, CHAVE);
    expect(assinatura).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect(verificarAssinatura(corpo, assinatura, CHAVE)).toBe(true);
  });

  it("aceita a assinatura em hex também", () => {
    const hex = Buffer.from(assinarCorpo(corpo, CHAVE), "base64").toString("hex");
    expect(verificarAssinatura(corpo, hex, CHAVE)).toBe(true);
  });

  it("recusa corpo alterado, chave errada, cabeçalho vazio ou lixo", () => {
    const assinatura = assinarCorpo(corpo, CHAVE);
    expect(verificarAssinatura(corpo + " ", assinatura, CHAVE)).toBe(false);
    expect(verificarAssinatura(corpo, assinatura, "outra-chave")).toBe(false);
    expect(verificarAssinatura(corpo, null, CHAVE)).toBe(false);
    expect(verificarAssinatura(corpo, "", CHAVE)).toBe(false);
    expect(verificarAssinatura(corpo, "nao-e-base64-nem-hex!!", CHAVE)).toBe(false);
    expect(verificarAssinatura(corpo, "YWJj", CHAVE)).toBe(false); // base64 curto demais
    expect(verificarAssinatura(corpo, assinatura, null)).toBe(false);
  });

  it("segredoIgual compara em tempo constante e recusa vazios", () => {
    expect(segredoIgual("abc", "abc")).toBe(true);
    expect(segredoIgual("abc", "abd")).toBe(false);
    expect(segredoIgual("abc", "abcd")).toBe(false);
    expect(segredoIgual("", "abc")).toBe(false);
    expect(segredoIgual(null, "abc")).toBe(false);
    expect(segredoIgual("abc", undefined)).toBe(false);
  });

  it("hashDoCorpo é sha256 em hex", () => {
    expect(hashDoCorpo("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(hashDoCorpo(corpo)).toMatch(/^[0-9a-f]{64}$/);
  });
});
