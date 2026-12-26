import { z } from "zod";

// Tipos da API v2 da AbacatePay (https://api.abacatepay.com/v2), lidos de forma tolerante:
// os objetos são `looseObject` (campos novos passam) e os enums conhecidos ficam ao lado,
// como listas, para a UI não quebrar quando a AbacatePay acrescentar um valor.
// Esta biblioteca não importa nada do sistema além de `zod`: é a mesma da frente 7 (Studio),
// com os campos de assinatura (frequency, cancelPolicy, portal) que o módulo Assinaturas usa.

export const BASE_V2 = "https://api.abacatepay.com/v2";

/** Toda chamada resolve (nunca lança) num envelope igual ao do SDK oficial. */
export type Resultado<T> =
  | { success: true; data: T; error: null; status: number }
  | { success: false; data: null; error: string; status: number | null; codigo: CodigoDeErro };

/** Classe do erro, para a UI escolher a frase certa (docs/UX.md §6). */
export const CODIGOS_DE_ERRO = [
  "nao_autorizado",       // Unauthorized · Invalid or inactive API key · API key has expired
  "versao_da_chave",      // API key version mismatch (chave v1 numa rota v2)
  "sem_permissao",        // Insufficient permissions
  "assinaturas_bloqueadas", // Subscription is not available for this store
  "limite",               // 429
  "entrada_invalida",     // 400/422
  "nao_encontrado",       // 404
  "rede",                 // fetch lançou / tempo esgotado
  "resposta_invalida",    // JSON ou formato fora do esperado
  "servidor",             // 5xx
  "desconhecido",
] as const;
export type CodigoDeErro = (typeof CODIGOS_DE_ERRO)[number];

export const METODOS = ["PIX", "CARD", "BOLETO"] as const;
export type Metodo = (typeof METODOS)[number];

export const STATUS_DO_CHECKOUT = ["PENDING", "EXPIRED", "CANCELLED", "PAID", "REFUNDED", "REDEEMED", "UNDER_DISPUTE"] as const;
export type StatusDoCheckout = (typeof STATUS_DO_CHECKOUT)[number];

export const FREQUENCIAS = ["ONE_TIME", "MULTIPLE_PAYMENTS", "SUBSCRIPTION"] as const;
export type Frequencia = (typeof FREQUENCIAS)[number];

export const CICLOS = ["WEEKLY", "MONTHLY", "QUARTERLY", "SEMIANNUALLY", "ANNUALLY"] as const;
export type Ciclo = (typeof CICLOS)[number];

export const STATUS_DA_ASSINATURA = ["PENDING", "ACTIVE", "CANCELLED"] as const;
export type StatusDaAssinatura = (typeof STATUS_DA_ASSINATURA)[number];

export const POLITICAS_DE_CANCELAMENTO = ["NOW", "NEXT_CYCLE"] as const;
export type PoliticaDeCancelamento = (typeof POLITICAS_DE_CANCELAMENTO)[number];

/** Eventos v2 dos webhooks (https://docs.abacatepay.com/pages/notificacoes/webhooks). */
export const EVENTOS_V2 = [
  "checkout.completed", "checkout.refunded", "checkout.disputed", "checkout.lost",
  "transparent.completed", "transparent.refunded", "transparent.disputed", "transparent.lost",
  "subscription.completed", "subscription.trial_started", "subscription.renewed", "subscription.payment_failed",
  "subscription.plan_changed", "subscription.cancelled",
  "payout.completed", "payout.failed", "transfer.completed", "transfer.failed",
  "pix_key.received", "pix_key.refunded",
] as const;
export type EventoV2 = (typeof EVENTOS_V2)[number];

// ----- objetos devolvidos pela API ---------------------------------------------------

const texto = z.string();
const textoOpcional = z.string().nullish();
const numeroOpcional = z.number().nullish();

export const ItemDoCheckoutSchema = z.looseObject({
  id: textoOpcional,
  externalId: textoOpcional,
  name: textoOpcional,
  quantity: numeroOpcional,
  price: numeroOpcional,
});

export const CheckoutSchema = z.looseObject({
  id: texto,
  externalId: textoOpcional,
  url: textoOpcional,
  amount: numeroOpcional,
  paidAmount: numeroOpcional,
  platformFee: numeroOpcional,
  items: z.array(ItemDoCheckoutSchema).nullish(),
  status: texto,
  methods: z.array(z.string()).nullish(),
  frequency: textoOpcional,
  devMode: z.boolean().nullish(),
  customerId: textoOpcional,
  returnUrl: textoOpcional,
  completionUrl: textoOpcional,
  receiptUrl: textoOpcional,
  metadata: z.unknown().optional(),
  /** Alguns retornos trazem o PIX do checkout; quando vier, a tela mostra o QR. */
  brCode: textoOpcional,
  brCodeBase64: textoOpcional,
  createdAt: textoOpcional,
  updatedAt: textoOpcional,
});
export type Checkout = z.infer<typeof CheckoutSchema>;

export const ProdutoSchema = z.looseObject({
  id: texto,
  externalId: textoOpcional,
  name: textoOpcional,
  price: numeroOpcional,
  currency: textoOpcional,
  devMode: z.boolean().nullish(),
  status: textoOpcional,
  cycle: textoOpcional,
  trialDays: numeroOpcional,
  createdAt: textoOpcional,
  updatedAt: textoOpcional,
});
export type Produto = z.infer<typeof ProdutoSchema>;

export const ClienteSchema = z.looseObject({
  id: texto,
  devMode: z.boolean().nullish(),
  name: textoOpcional,
  cellphone: textoOpcional,
  email: textoOpcional,
  taxId: textoOpcional,
  country: textoOpcional,
  metadata: z.unknown().optional(),
});
export type Cliente = z.infer<typeof ClienteSchema>;

export const WebhookSchema = z.looseObject({
  id: texto,
  name: textoOpcional,
  endpoint: textoOpcional,
  events: z.array(z.string()).nullish(),
  devMode: z.boolean().nullish(),
  v2: z.boolean().nullish(),
});
export type Webhook = z.infer<typeof WebhookSchema>;

export const LojaSchema = z.looseObject({
  id: texto,
  name: textoOpcional,
  balance: z
    .looseObject({ available: numeroOpcional, pending: numeroOpcional, blocked: numeroOpcional, processingAnticipation: numeroOpcional })
    .nullish(),
});
export type Loja = z.infer<typeof LojaSchema>;

export const AssinaturaSchema = z.looseObject({
  id: texto,
  checkoutId: textoOpcional,
  customerId: textoOpcional,
  externalId: textoOpcional,
  amount: numeroOpcional,
  currency: textoOpcional,
  status: texto,
  method: textoOpcional,
  frequency: textoOpcional,
  devMode: z.boolean().nullish(),
  trialDays: numeroOpcional,
  trialEndsAt: textoOpcional,
  retryPolicy: z.looseObject({ maxRetry: numeroOpcional, retryEvery: numeroOpcional }).nullish(),
  canceledAt: textoOpcional,
  cancelPolicy: textoOpcional,
  cancelledDueTo: textoOpcional,
  createdAt: textoOpcional,
  updatedAt: textoOpcional,
});
export type Assinatura = z.infer<typeof AssinaturaSchema>;

/** `POST /subscriptions/create` devolve um Billing (`bill_…`) com `url`; a `subs_…` nasce depois do 1º pagamento. */
export const CheckoutDaAssinaturaSchema = CheckoutSchema;

export const PortalSchema = z.looseObject({
  id: texto,
  url: texto,
});
export type Portal = z.infer<typeof PortalSchema>;

export const ListaSchema = <T extends z.ZodType>(item: T) => z.array(item);

// ----- entradas ---------------------------------------------------------------------

export interface ItemDePedido {
  /** `prod_…` ou o `externalId` do produto. */
  id: string;
  quantity: number;
}

export interface CriarCheckoutEntrada {
  items: ItemDePedido[];
  methods?: Metodo[];
  returnUrl?: string;
  completionUrl?: string;
  customerId?: string;
  coupons?: string[];
  /** Idempotente: repetir o mesmo `externalId` devolve o mesmo checkout. */
  externalId?: string;
  metadata?: Record<string, unknown>;
  card?: { maxInstallments?: number; passFeesToCustomer?: boolean };
  pix?: { discount?: number };
}

export interface CriarClienteEntrada {
  email: string;
  name?: string;
  cellphone?: string;
  taxId?: string;
  zipCode?: string;
  /** A AbacatePay só aceita strings aqui. */
  metadata?: Record<string, string>;
}

export interface CriarProdutoEntrada {
  externalId: string;
  name: string;
  /** Centavos, ≥ 1. */
  price: number;
  currency?: "BRL";
  description?: string;
  imageUrl?: string;
  /** Omitido = produto avulso (passe ou recarga). Com ciclo = assinatura. */
  cycle?: Ciclo;
  trialDays?: number;
}

export interface CriarWebhookEntrada {
  name: string;
  /** HTTPS pública. */
  endpoint: string;
  /** ≥ 32 caracteres. */
  secret: string;
  events: EventoV2[];
}

export interface CriarAssinaturaEntrada {
  items: ItemDePedido[];
  customerId?: string;
  methods?: Array<"PIX" | "CARD">;
  retryPolicy?: { maxRetry?: number; retryEvery?: number };
  card?: { maxInstallments?: number; passFeesToCustomer?: boolean };
  coupons?: string[];
  returnUrl?: string;
  completionUrl?: string;
  externalId?: string;
  metadata?: Record<string, unknown>;
}

export interface CriarPortalEntrada {
  customerId: string;
  checkoutId: string;
}

export type BuscaDeCheckout = { id: string } | { externalId: string } | { customerId: string };
export type BuscaDeAssinatura = { id: string } | { externalId: string } | { customerId: string };
export type ListaDeAssinaturas = { checkoutId?: string; status?: StatusDaAssinatura; customerId?: string; limit?: number; after?: string };
export type BuscaDeProduto = { id?: string; externalId?: string; name?: string; limit?: number; after?: string };
export type BuscaDeCliente = { id?: string; email?: string; taxId?: string; name?: string; cellphone?: string; limit?: number; after?: string };

// ----- webhook ------------------------------------------------------------------------

/** Envelope v2 `{ id:"log_…", event, apiVersion:2, devMode, data }`; v1 vinha sem `apiVersion`. */
export const EnvelopeDoWebhookSchema = z.looseObject({
  id: textoOpcional,
  event: texto,
  apiVersion: z.number().nullish(),
  devMode: z.boolean().nullish(),
  data: z.unknown().optional(),
});
export type EnvelopeDoWebhook = z.infer<typeof EnvelopeDoWebhookSchema>;

export const TIPOS_NORMALIZADOS = [
  // checkouts e PIX transparente (o Studio usa)
  "pagamento_confirmado", "pagamento_estornado", "pagamento_contestado",
  // assinaturas (o módulo Assinaturas usa)
  "assinatura_paga", "assinatura_renovada", "assinatura_trial", "assinatura_falhou", "assinatura_cancelada", "assinatura_plano_trocado",
  "ignorado",
] as const;
export type TipoNormalizado = (typeof TIPOS_NORMALIZADOS)[number];

export interface EventoNormalizado {
  /** Chave da idempotência: o `id` do evento (`log_…`) ou, sem ele, `corpo:<sha256>`. */
  idExterno: string;
  /** Como veio: `checkout.completed`, `subscription.renewed`, `billing.paid`… */
  tipoBruto: string;
  tipo: TipoNormalizado;
  versao: 1 | 2;
  devMode: boolean;
  frequency: Frequencia | string | null;
  /** O nosso id (`externalId` do checkout/assinatura). */
  externalId: string | null;
  /** `subs_…`, `bill_…` ou `pix_char_…` — o objeto principal do evento. */
  abacatepayId: string | null;
  /** `bill_…` do checkout, quando o evento traz um. */
  checkoutId: string | null;
  /** `card_…`/`pix_…` do pagamento, quando o evento traz um. */
  pagamentoId: string | null;
  valorCentavos: number | null;
  metodo: string | null;
  cliente: { id: string | null; email: string | null; nome: string | null };
  /** Só em `subscription.*`. */
  assinatura: {
    id: string | null;
    status: string | null;
    frequency: string | null;
    cancelPolicy: string | null;
    cancelledDueTo: string | null;
    trialEndsAt: string | null;
  } | null;
  metadata: Record<string, unknown>;
  /** Por que foi ignorado, ou `data.reason` do estorno/contestação. */
  motivo: string | null;
}

export type ResultadoDaNormalizacao = { ok: true; evento: EventoNormalizado } | { ok: false; erro: string };
