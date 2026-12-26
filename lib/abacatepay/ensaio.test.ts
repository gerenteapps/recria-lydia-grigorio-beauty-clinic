import { describe, expect, it } from "vitest";
import { eventoDeEnsaio } from "./ensaio";
import { normalizar } from "./normalizar";
import { hashDoCorpo } from "./assinatura";

// O "Simular pagamento" do ensaio manda um subscription.completed no formato real da v2:
// o mesmo normalizar da rota tem que ler dele o que leria de um webhook de verdade.

describe("eventoDeEnsaio", () => {
  const entrada = {
    assinaturaId: "5f1c2b3a-4d5e-4f60-9a7b-8c9d0e1f2a3b",
    checkoutId: "bill_ensaio_0123456789ab",
    valorCentavos: 120000,
    ciclo: "ANNUALLY" as const,
    clienteId: "cust_ensaio_aaaaaaaaaaaa",
    clienteEmail: "ana@exemplo.com.br",
    semente: "clique-1",
    agora: new Date("2026-12-05T12:00:00Z"),
  };

  it("normaliza como assinatura_paga, com externalId = assinatura e frequency SUBSCRIPTION no checkout", () => {
    const corpo = JSON.stringify(eventoDeEnsaio(entrada));
    const r = normalizar(JSON.parse(corpo), { hashDoCorpo: hashDoCorpo(corpo) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.evento).toMatchObject({
      tipo: "assinatura_paga",
      versao: 2,
      devMode: true,
      frequency: "SUBSCRIPTION",
      externalId: entrada.assinaturaId,
      checkoutId: entrada.checkoutId,
      valorCentavos: 120000,
      metodo: "PIX",
    });
    expect(r.evento.idExterno).toMatch(/^log_ensaio_[0-9a-f]{12}$/);
    expect(r.evento.assinatura?.frequency).toBe("ANNUALLY");
  });

  it("mesma semente → mesmo id (idempotente); sem semente → um id por clique", () => {
    expect(eventoDeEnsaio(entrada).id).toBe(eventoDeEnsaio(entrada).id);
    const { semente: _semente, ...semSemente } = entrada;
    void _semente;
    expect(eventoDeEnsaio(semSemente).id).not.toBe(eventoDeEnsaio(semSemente).id);
  });
});
