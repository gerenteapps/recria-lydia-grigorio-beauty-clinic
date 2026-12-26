import { describe, expect, it } from "vitest";
import { assinarCorpo, verificarAssinatura } from "./assinar";

describe("assinatura HMAC t=…,v1=…", () => {
  const segredo = "whsec_teste_123456789";
  const corpo = JSON.stringify({ evento: "lead_mudou_coluna", lead: { id: "1" } });

  it("assina e verifica; corpo ou segredo diferentes falham", () => {
    const cabecalho = assinarCorpo(segredo, corpo, 1_765_000_000);
    expect(cabecalho).toMatch(/^t=1765000000,v1=[0-9a-f]{64}$/);
    expect(verificarAssinatura(segredo, corpo, cabecalho, 300, 1_765_000_010)).toBe(true);
    expect(verificarAssinatura(segredo, corpo + " ", cabecalho, 300, 1_765_000_010)).toBe(false);
    expect(verificarAssinatura("outro", corpo, cabecalho, 300, 1_765_000_010)).toBe(false);
  });
  it("recusa replay fora da tolerância e cabeçalho malformado", () => {
    const cabecalho = assinarCorpo(segredo, corpo, 1_765_000_000);
    expect(verificarAssinatura(segredo, corpo, cabecalho, 300, 1_765_000_301)).toBe(false);
    expect(verificarAssinatura(segredo, corpo, "v1=abc", 300, 1_765_000_000)).toBe(false);
    expect(verificarAssinatura(segredo, corpo, null)).toBe(false);
  });
});
