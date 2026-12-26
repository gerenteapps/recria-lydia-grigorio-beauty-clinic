import { EnvelopeDoWebhookSchema, type EventoNormalizado, type ResultadoDaNormalizacao, type TipoNormalizado } from "./tipos";

// Leitura tolerante do webhook: v2 (checkout.*, transparent.*, subscription.*) e v1
// (billing.paid). Não decide o que fazer: só classifica e extrai os ids. A rota grava o
// evento e a RPC aplica. Pagamento de assinatura também dispara checkout.completed com
// frequency SUBSCRIPTION — esse é ignorado aqui para não contar duas vezes.

type Objeto = Record<string, unknown>;

const obj = (v: unknown): Objeto => (v && typeof v === "object" && !Array.isArray(v) ? (v as Objeto) : {});

function str(v: unknown, max = 200): string | null {
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
}

function inteiro(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return Math.round(v);
  if (typeof v === "string" && v.trim() && Number.isFinite(Number(v))) return Math.round(Number(v));
  return null;
}

/** Zero vira nulo: um paidAmount 0 (tentativa que falhou) não é o valor da cobrança. */
const semZero = (n: number | null): number | null => (n === 0 ? null : n);

function primeiro<T>(...valores: (T | null | undefined)[]): T | null {
  for (const v of valores) if (v !== null && v !== undefined) return v;
  return null;
}

export function normalizar(json: unknown, opcoes: { hashDoCorpo: string }): ResultadoDaNormalizacao {
  const envelope = EnvelopeDoWebhookSchema.safeParse(json);
  if (!envelope.success) return { ok: false, erro: "formato inválido: esperado { id, event, data }" };
  const tipoBruto = envelope.data.event.trim().toLowerCase();
  if (!tipoBruto) return { ok: false, erro: "evento sem nome" };

  const idExterno = str(envelope.data.id, 120) ?? `corpo:${opcoes.hashDoCorpo.slice(0, 32)}`;
  const versao: 1 | 2 = envelope.data.apiVersion === 2 || !/^(billing|withdraw)\./.test(tipoBruto) ? 2 : 1;
  const devMode = envelope.data.devMode === true;

  const data = obj(envelope.data.data);
  const checkout = obj(data.checkout);
  const subscription = obj(data.subscription);
  const transparent = obj(data.transparent);
  const billing = obj(data.billing); // v1
  const payment = obj(data.payment);
  const customer = obj(data.customer);
  const payer = obj(data.payerInformation);
  const clienteV1 = obj(billing.customer);
  const metadadosV1 = obj(clienteV1.metadata);

  const frequency = primeiro(str(checkout.frequency), str(subscription.frequency), str(billing.frequency), str(transparent.frequency));
  const evento: EventoNormalizado = {
    idExterno,
    tipoBruto,
    tipo: "ignorado",
    versao,
    devMode,
    frequency,
    externalId: primeiro(str(checkout.externalId), str(subscription.externalId), str(transparent.externalId), str(billing.externalId)),
    abacatepayId: primeiro(str(subscription.id), str(checkout.id), str(transparent.id), str(billing.id)),
    checkoutId: primeiro(str(checkout.id), str(subscription.checkoutId), str(billing.id)),
    pagamentoId: str(payment.id),
    valorCentavos: primeiro(
      semZero(inteiro(payment.paidAmount)),
      inteiro(payment.amount),
      inteiro(subscription.amount),
      semZero(inteiro(checkout.paidAmount)),
      inteiro(checkout.amount),
      inteiro(transparent.amount),
      inteiro(billing.amount),
    ),
    metodo: primeiro(str(payer.method), str(subscription.method), str(payment.method))?.toUpperCase() ?? null,
    cliente: {
      id: primeiro(str(customer.id), str(checkout.customerId), str(transparent.customerId), str(clienteV1.id)),
      email: primeiro(str(customer.email), str(metadadosV1.email)),
      nome: primeiro(str(customer.name), str(metadadosV1.name)),
    },
    assinatura: null,
    metadata: obj(primeiro(checkout.metadata, subscription.metadata, transparent.metadata, billing.metadata)),
    motivo: null,
  };

  if (tipoBruto.startsWith("subscription.")) {
    evento.assinatura = {
      id: str(subscription.id),
      status: str(subscription.status),
      frequency: str(subscription.frequency),
      cancelPolicy: str(subscription.cancelPolicy)?.toUpperCase() ?? null,
      cancelledDueTo: str(subscription.cancelledDueTo),
      trialEndsAt: str(subscription.trialEndsAt),
    };
    const tipos: Record<string, TipoNormalizado> = {
      "subscription.completed": "assinatura_paga",
      "subscription.renewed": "assinatura_renovada",
      "subscription.trial_started": "assinatura_trial",
      "subscription.payment_failed": "assinatura_falhou",
      "subscription.cancelled": "assinatura_cancelada",
      "subscription.plan_changed": "assinatura_plano_trocado",
    };
    const tipo = tipos[tipoBruto];
    if (tipo) {
      evento.tipo = tipo;
      if (tipo === "assinatura_cancelada") evento.motivo = evento.assinatura.cancelledDueTo;
    } else {
      evento.motivo = `evento de assinatura desconhecido: ${tipoBruto}`;
    }
    return { ok: true, evento };
  }

  switch (tipoBruto) {
    case "checkout.completed":
      if ((frequency ?? "").toUpperCase() === "SUBSCRIPTION") {
        evento.motivo = "pagamento de assinatura: tratado por subscription.completed/renewed";
      } else {
        evento.tipo = "pagamento_confirmado";
      }
      break;
    case "transparent.completed":
    case "billing.paid":
      evento.tipo = "pagamento_confirmado";
      break;
    case "checkout.refunded":
    case "transparent.refunded":
      evento.tipo = "pagamento_estornado";
      evento.motivo = str(data.reason);
      break;
    case "checkout.disputed":
    case "checkout.lost":
    case "transparent.disputed":
    case "transparent.lost":
      evento.tipo = "pagamento_contestado";
      evento.motivo = str(data.reason);
      break;
    default:
      evento.motivo = `evento fora do escopo: ${tipoBruto}`;
  }
  return { ok: true, evento };
}

/** PIX → pix, CARD → cartao, BOLETO → boleto (como a coluna cobranca.metodo). */
export function metodoInterno(metodo: string | null | undefined): "pix" | "cartao" | "boleto" | null {
  switch ((metodo ?? "").toUpperCase()) {
    case "PIX":
      return "pix";
    case "CARD":
      return "cartao";
    case "BOLETO":
      return "boleto";
    default:
      return null;
  }
}
