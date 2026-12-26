import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { metodoInterno, normalizar } from "./normalizar";
import { hashDoCorpo } from "./assinatura";

// Payloads reais da doc da AbacatePay (docs/pesquisa/abacatepay.md §3) em fixtures/*.json.
const fixture = (nome: string): { texto: string; json: unknown } => {
  const texto = readFileSync(join(import.meta.dirname, "fixtures", `${nome}.json`), "utf8");
  return { texto, json: JSON.parse(texto) };
};
const normalizarFixture = (nome: string) => {
  const { texto, json } = fixture(nome);
  const r = normalizar(json, { hashDoCorpo: hashDoCorpo(texto) });
  if (!r.ok) throw new Error(r.erro);
  return r.evento;
};

describe("normalizar · subscription.*", () => {
  it("subscription.completed → assinatura_paga com subs_, bill_, card_, valor e cliente", () => {
    const e = normalizarFixture("subscription-completed");
    expect(e.tipo).toBe("assinatura_paga");
    expect(e.tipoBruto).toBe("subscription.completed");
    expect(e.idExterno).toBe("log_sub_completed_7f3a9c1e");
    expect(e.versao).toBe(2);
    expect(e.devMode).toBe(true);
    expect(e.abacatepayId).toBe("subs_k2m9x4d7q1");
    expect(e.checkoutId).toBe("bill_x9y8z7w6v5");
    expect(e.pagamentoId).toBe("card_p0o9i8u7y6");
    expect(e.externalId).toBe("5f1c2b3a-4d5e-4f60-9a7b-8c9d0e1f2a3b");
    expect(e.valorCentavos).toBe(9700);
    expect(e.metodo).toBe("CARD");
    expect(e.frequency).toBe("SUBSCRIPTION");
    expect(e.cliente).toEqual({ id: "cust_a1b2c3d4e5", email: "maria@exemplo.com.br", nome: "Maria da Silva" });
    expect(e.assinatura).toEqual({ id: "subs_k2m9x4d7q1", status: "ACTIVE", frequency: "MONTHLY", cancelPolicy: null, cancelledDueTo: null, trialEndsAt: null });
    expect(e.metadata).toMatchObject({ assinatura_id: "5f1c2b3a-4d5e-4f60-9a7b-8c9d0e1f2a3b" });
    expect(e.motivo).toBeNull();
  });

  it("subscription.renewed → assinatura_renovada com o pagamento novo", () => {
    const e = normalizarFixture("subscription-renewed");
    expect(e.tipo).toBe("assinatura_renovada");
    expect(e.pagamentoId).toBe("card_r1e2n3e4w5");
    expect(e.valorCentavos).toBe(9700);
    expect(e.checkoutId).toBe("bill_x9y8z7w6v5");
  });

  it("subscription.payment_failed → assinatura_falhou; paidAmount 0 não vira o valor", () => {
    const e = normalizarFixture("subscription-payment-failed");
    expect(e.tipo).toBe("assinatura_falhou");
    expect(e.pagamentoId).toBe("card_f1a2i3l4u5");
    expect(e.valorCentavos).toBe(9700);
    expect(e.assinatura?.status).toBe("ACTIVE");
  });

  it("subscription.cancelled com NEXT_CYCLE → assinatura_cancelada, política e motivo", () => {
    const e = normalizarFixture("subscription-cancelled-next-cycle");
    expect(e.tipo).toBe("assinatura_cancelada");
    expect(e.assinatura?.cancelPolicy).toBe("NEXT_CYCLE");
    expect(e.assinatura?.cancelledDueTo).toBeNull();
    expect(e.motivo).toBeNull();
    expect(e.pagamentoId).toBeNull();
  });

  it("subscription.cancelled com NOW por PAYMENT_FAILED → motivo preenchido", () => {
    const e = normalizarFixture("subscription-cancelled-now");
    expect(e.tipo).toBe("assinatura_cancelada");
    expect(e.assinatura?.cancelPolicy).toBe("NOW");
    expect(e.motivo).toBe("PAYMENT_FAILED");
    expect(e.abacatepayId).toBe("subs_q7w8e9r0t1");
    expect(e.valorCentavos).toBe(120000);
    expect(e.metodo).toBe("PIX");
  });

  it("subscription.trial_started → assinatura_trial com o fim do teste", () => {
    const e = normalizarFixture("subscription-trial-started");
    expect(e.tipo).toBe("assinatura_trial");
    expect(e.assinatura?.trialEndsAt).toBe("2026-12-12T14:02:11.000Z");
  });

  it("subscription.plan_changed → assinatura_plano_trocado; subscription.inventado → ignorado", () => {
    const base = fixture("subscription-renewed").json as { event: string };
    const troca = normalizar({ ...base, event: "subscription.plan_changed" }, { hashDoCorpo: "f".repeat(64) });
    expect(troca.ok && troca.evento.tipo).toBe("assinatura_plano_trocado");
    const inventado = normalizar({ ...base, event: "subscription.inventado" }, { hashDoCorpo: "f".repeat(64) });
    expect(inventado.ok && inventado.evento.tipo).toBe("ignorado");
    expect(inventado.ok && inventado.evento.motivo).toMatch(/desconhecido/);
  });
});

describe("normalizar · checkouts, v1 e lixo", () => {
  it("checkout.completed com frequency SUBSCRIPTION → ignorado (senão contaria duas vezes)", () => {
    const e = normalizarFixture("checkout-completed-subscription");
    expect(e.tipo).toBe("ignorado");
    expect(e.motivo).toMatch(/subscription\.completed/);
    expect(e.checkoutId).toBe("bill_x9y8z7w6v5");
    expect(e.frequency).toBe("SUBSCRIPTION");
  });

  it("checkout.completed avulso (PIX) → pagamento_confirmado (o Studio usa; o módulo ignora na rota)", () => {
    const e = normalizarFixture("checkout-completed-pix");
    expect(e.tipo).toBe("pagamento_confirmado");
    expect(e.abacatepayId).toBe("bill_h6j7k8l9m0");
    expect(e.externalId).toBe("pedido-avulso-001");
    expect(e.valorCentavos).toBe(4900);
    expect(e.metodo).toBe("PIX");
    expect(e.assinatura).toBeNull();
  });

  it("billing.paid (v1) → pagamento_confirmado versao 1", () => {
    const e = normalizarFixture("billing-paid-v1");
    expect(e.tipo).toBe("pagamento_confirmado");
    expect(e.versao).toBe(1);
    expect(e.abacatepayId).toBe("bill_v1legado01");
    expect(e.valorCentavos).toBe(9700);
    expect(e.cliente.email).toBe("maria@exemplo.com.br");
  });

  it("checkout.refunded traz o motivo; payout.completed é ignorado", () => {
    const estorno = normalizar({ id: "log_r", event: "checkout.refunded", apiVersion: 2, devMode: false, data: { checkout: { id: "bill_1", amount: 100 }, reason: "pedido do cliente" } }, { hashDoCorpo: "0".repeat(64) });
    expect(estorno.ok && estorno.evento.tipo).toBe("pagamento_estornado");
    expect(estorno.ok && estorno.evento.motivo).toBe("pedido do cliente");
    const saque = normalizar({ id: "log_p", event: "payout.completed", apiVersion: 2, data: { withdraw: { id: "tran_1" } } }, { hashDoCorpo: "0".repeat(64) });
    expect(saque.ok && saque.evento.tipo).toBe("ignorado");
  });

  it("sem id usa corpo:<hash>; sem event ou fora de um objeto → erro", () => {
    const semId = normalizar({ event: "subscription.renewed", data: {} }, { hashDoCorpo: "ab".repeat(32) });
    expect(semId.ok && semId.evento.idExterno).toBe(`corpo:${"ab".repeat(16)}`);
    expect(normalizar({ data: {} }, { hashDoCorpo: "0".repeat(64) }).ok).toBe(false);
    expect(normalizar("texto", { hashDoCorpo: "0".repeat(64) }).ok).toBe(false);
    expect(normalizar(null, { hashDoCorpo: "0".repeat(64) }).ok).toBe(false);
    expect(normalizar({ event: "   " }, { hashDoCorpo: "0".repeat(64) }).ok).toBe(false);
  });

  it("metodoInterno traduz para a coluna cobranca.metodo", () => {
    expect(metodoInterno("PIX")).toBe("pix");
    expect(metodoInterno("card")).toBe("cartao");
    expect(metodoInterno("BOLETO")).toBe("boleto");
    expect(metodoInterno(null)).toBeNull();
    expect(metodoInterno("APPLE_PAY")).toBeNull();
  });
});
