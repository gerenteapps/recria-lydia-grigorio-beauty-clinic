import { createHash } from "node:crypto";
import { criarClienteAbacatePay, type ClienteAbacatePay } from "./cliente";

// Ensaio (ABACATEPAY_MODO=ensaio): um `fetch` falso que responde como a API v2, sem rede.
// O cliente real passa por cima dele, então o código de produção é o mesmo. O checkout
// vira uma URL local (/assinaturas/ensaio/[bill]) com o botão "Simular pagamento", que
// posta um subscription.completed assinado no próprio webhook.

export const BASE_ENSAIO = "https://ensaio.abacatepay.invalid/v2";
export const PREFIXO_BILL_ENSAIO = "bill_ensaio_";

export function ehIdDeEnsaio(id: string | null | undefined): boolean {
  return typeof id === "string" && /^(bill|prod|cust|subs|cpl|webh_dev)_ensaio_/.test(id);
}

const curto = (semente: string) => createHash("sha256").update(semente, "utf8").digest("hex").slice(0, 12);

export interface OpcoesDoEnsaio {
  /** Origem do sistema (NEXT_PUBLIC_SITE_URL), para montar a URL do checkout falso. */
  origem: string;
}

interface ProdutoDeEnsaio {
  id: string;
  externalId: string;
  name: string;
  price: number;
  currency: string;
  status: string;
  cycle: string | null;
  devMode: true;
  createdAt: string;
  updatedAt: string;
}

export function fetchDeEnsaio({ origem }: OpcoesDoEnsaio): typeof fetch {
  const produtos = new Map<string, ProdutoDeEnsaio>();
  const base = origem.replace(/\/+$/, "");

  const json = (status: number, corpo: unknown) =>
    new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });
  const ok = (data: unknown) => json(200, { data, success: true, error: null });
  const erro = (status: number, mensagem: string) => json(status, { data: null, success: false, error: mensagem });

  return async (entrada, init) => {
    const bruto = typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    const url = new URL(bruto);
    const caminho = url.pathname.replace(/^.*\/v2(?=\/)/, "");
    const cabecalhos = new Headers(init?.headers);
    if (!/^Bearer\s+\S+/.test(cabecalhos.get("authorization") ?? "")) return erro(401, "Unauthorized");
    let corpo: Record<string, unknown> = {};
    if (typeof init?.body === "string" && init.body) {
      try {
        corpo = JSON.parse(init.body) as Record<string, unknown>;
      } catch {
        return erro(400, "Invalid API call");
      }
    }
    const agora = new Date().toISOString();
    const q = (nome: string) => url.searchParams.get(nome);

    switch (caminho) {
      case "/products/create": {
        const externalId = String(corpo.externalId ?? "");
        if (!externalId || typeof corpo.name !== "string" || typeof corpo.price !== "number" || corpo.price < 1) return erro(400, "Invalid API call");
        const existente = produtos.get(externalId);
        if (existente) return erro(400, "Product with this externalId already exists");
        const produto: ProdutoDeEnsaio = {
          id: `prod_ensaio_${curto(externalId)}`,
          externalId,
          name: corpo.name,
          price: corpo.price,
          currency: "BRL",
          status: "ACTIVE",
          cycle: typeof corpo.cycle === "string" ? corpo.cycle : null,
          devMode: true,
          createdAt: agora,
          updatedAt: agora,
        };
        produtos.set(externalId, produto);
        return ok(produto);
      }
      case "/products/get": {
        const p = [...produtos.values()].find((x) => x.externalId === q("externalId") || x.id === q("id"));
        return p ? ok(p) : erro(404, "Product not found");
      }
      case "/products/list":
        return ok([...produtos.values()]);

      case "/customers/create": {
        if (typeof corpo.email !== "string" || !corpo.email.includes("@")) return erro(400, "Invalid API call");
        const semente = String(corpo.taxId || corpo.email || corpo.cellphone);
        return ok({
          id: `cust_ensaio_${curto(semente.toLowerCase())}`,
          devMode: true,
          name: corpo.name ?? null,
          cellphone: corpo.cellphone ?? null,
          email: corpo.email,
          taxId: corpo.taxId ?? null,
          country: "BR",
          metadata: corpo.metadata ?? {},
        });
      }
      case "/customers/list":
        return ok([]);

      case "/checkouts/create":
      case "/subscriptions/create": {
        const itens = Array.isArray(corpo.items) ? (corpo.items as { id?: unknown; quantity?: unknown }[]) : [];
        if (itens.length === 0) return erro(400, "Invalid API call: items");
        const externalId = typeof corpo.externalId === "string" && corpo.externalId ? corpo.externalId : curto(`${agora}${Math.random()}`);
        const id = `${PREFIXO_BILL_ENSAIO}${curto(externalId)}`;
        const metadata = corpo.metadata && typeof corpo.metadata === "object" ? (corpo.metadata as Record<string, unknown>) : {};
        const items = itens.map((i) => {
          const produto = [...produtos.values()].find((p) => p.id === i.id || p.externalId === i.id);
          const quantity = typeof i.quantity === "number" ? i.quantity : 1;
          const price = produto?.price ?? Number(metadata.preco_centavos ?? 0);
          return { id: produto?.id ?? String(i.id ?? ""), externalId: produto?.externalId ?? null, name: produto?.name ?? null, quantity, price };
        });
        const amount = items.reduce((s, i) => s + i.price * i.quantity, 0);
        return ok({
          id,
          externalId,
          url: `${base}/assinaturas/ensaio/${id}`,
          amount,
          paidAmount: 0,
          platformFee: 0,
          items,
          status: "PENDING",
          methods: Array.isArray(corpo.methods) ? corpo.methods : ["PIX", "CARD"],
          frequency: caminho === "/subscriptions/create" ? "SUBSCRIPTION" : "ONE_TIME",
          coupons: [],
          devMode: true,
          customerId: corpo.customerId ?? null,
          returnUrl: corpo.returnUrl ?? null,
          completionUrl: corpo.completionUrl ?? null,
          receiptUrl: null,
          metadata,
          createdAt: agora,
          updatedAt: agora,
        });
      }
      case "/checkouts/get":
        return ok({ id: q("id") ?? `${PREFIXO_BILL_ENSAIO}${curto(q("externalId") ?? "")}`, externalId: q("externalId"), status: "PENDING", devMode: true, frequency: "ONE_TIME" });

      case "/subscriptions/get":
        return ok({ id: q("id") ?? `subs_ensaio_${curto(q("externalId") ?? q("customerId") ?? "")}`, status: "ACTIVE", devMode: true, externalId: q("externalId"), customerId: q("customerId") });
      case "/subscriptions/list":
        // No ensaio o pagamento chega pelo botão "Simular pagamento" (webhook), nunca por conciliação
        return ok([]);
      case "/subscriptions/cancel":
        if (typeof corpo.id !== "string") return erro(400, "Invalid API call: id");
        return ok({ id: corpo.id, status: "CANCELLED", devMode: true, updatedAt: agora });

      case "/customer-portal/create":
        return ok({ id: `cpl_ensaio_${curto(String(corpo.customerId ?? ""))}`, url: `${base}/assinaturas/ensaio/portal` });

      case "/webhooks/create":
        return ok({ id: "webh_dev_ensaio", name: corpo.name ?? null, endpoint: corpo.endpoint ?? null, events: corpo.events ?? [], devMode: true, v2: true });

      case "/stores/get":
        return ok({ id: "store_ensaio", name: "Loja de ensaio", balance: { available: 0, pending: 0, blocked: 0, processingAnticipation: 0 } });

      default:
        return erro(404, `Invalid API call: ${caminho}`);
    }
  };
}

/** Cliente com a API falsa por baixo: mesma interface, zero rede. */
export function criarClienteDeEnsaio(opcoes: OpcoesDoEnsaio): ClienteAbacatePay {
  return criarClienteAbacatePay({ chave: "abc_dev_ensaio", base: BASE_ENSAIO, fetch: fetchDeEnsaio(opcoes) });
}

// ----- evento do "Simular pagamento" ------------------------------------------------------

export interface EntradaDoEventoDeEnsaio {
  /** O nosso id da assinatura (vai como checkout.externalId, como na API real). */
  assinaturaId: string;
  /** bill_ensaio_… devolvido pelo subscriptions/create do ensaio. */
  checkoutId: string;
  valorCentavos: number;
  ciclo: "MONTHLY" | "ANNUALLY";
  clienteId?: string | null;
  clienteNome?: string | null;
  clienteEmail?: string | null;
  metodo?: "PIX" | "CARD";
  metadata?: Record<string, unknown>;
  /** Fixo nos testes; sem ele, um id novo a cada clique (cada clique é um pagamento). */
  semente?: string;
  agora?: Date;
}

/**
 * Um `subscription.completed` no formato real da v2 (mesmo desenho da fixture
 * subscription-completed.json), com devMode: true e ids de ensaio. A tela
 * /assinaturas/ensaio/[bill] manda isto, assinado, para o próprio webhook.
 */
export function eventoDeEnsaio(entrada: EntradaDoEventoDeEnsaio): Record<string, unknown> {
  const agora = (entrada.agora ?? new Date()).toISOString();
  const semente = entrada.semente ?? `${entrada.checkoutId}:${agora}:${Math.random()}`;
  const metodo = entrada.metodo ?? "PIX";
  const subs = `subs_ensaio_${curto(entrada.checkoutId)}`;
  return {
    id: `log_ensaio_${curto(semente)}`,
    event: "subscription.completed",
    apiVersion: 2,
    devMode: true,
    data: {
      subscription: {
        id: subs,
        amount: entrada.valorCentavos,
        currency: "BRL",
        method: metodo,
        status: "ACTIVE",
        frequency: entrada.ciclo,
        canceledAt: null,
        cancelPolicy: null,
        cancelledDueTo: null,
      },
      customer: { id: entrada.clienteId ?? null, name: entrada.clienteNome ?? null, email: entrada.clienteEmail ?? null, taxId: null },
      checkout: {
        id: entrada.checkoutId,
        externalId: entrada.assinaturaId,
        amount: entrada.valorCentavos,
        paidAmount: entrada.valorCentavos,
        platformFee: 0,
        status: "PAID",
        methods: ["PIX", "CARD"],
        frequency: "SUBSCRIPTION",
        devMode: true,
        customerId: entrada.clienteId ?? null,
        metadata: entrada.metadata ?? { assinatura_id: entrada.assinaturaId },
        createdAt: agora,
        updatedAt: agora,
      },
      payment: {
        id: `${metodo === "PIX" ? "pix" : "card"}_ensaio_${curto(`pagamento:${semente}`)}`,
        externalId: null,
        amount: entrada.valorCentavos,
        paidAmount: entrada.valorCentavos,
        platformFee: 0,
        status: "APPROVED",
        receiptUrl: null,
        metadata: {},
      },
      payerInformation: { method: metodo, utms: {} },
    },
  };
}
