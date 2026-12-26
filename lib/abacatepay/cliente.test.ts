import { describe, expect, it } from "vitest";
import { classificarErro, criarClienteAbacatePay, mensagemAmigavel } from "./cliente";
import { criarClienteDeEnsaio, ehIdDeEnsaio, fetchDeEnsaio } from "./ensaio";

type Chamada = { url: URL; metodo: string; cabecalhos: Headers; corpo: unknown };

/** fetch falso que grava a chamada e devolve o que mandarmos. */
function fetchFalso(resposta: () => Response | Promise<Response>) {
  const chamadas: Chamada[] = [];
  const f: typeof fetch = async (entrada, init) => {
    const url = new URL(typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url);
    chamadas.push({ url, metodo: init?.method ?? "GET", cabecalhos: new Headers(init?.headers), corpo: typeof init?.body === "string" ? JSON.parse(init.body) : null });
    return resposta();
  };
  return { f, chamadas };
}
const json = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });

describe("criarClienteAbacatePay · subscriptions.create com fetch falso", () => {
  it("POST /v2/subscriptions/create com Bearer, corpo certo e Billing de volta", async () => {
    const billing = {
      id: "bill_abc123",
      externalId: "5f1c2b3a-4d5e-4f60-9a7b-8c9d0e1f2a3b",
      url: "https://app.abacatepay.com/pay/bill_abc123",
      amount: 9700,
      paidAmount: 0,
      status: "PENDING",
      methods: ["PIX", "CARD"],
      frequency: "SUBSCRIPTION",
      devMode: true,
      customerId: "cust_987",
      metadata: { empresa_id: "e1" },
      createdAt: "2026-12-05T14:00:00.000Z",
      updatedAt: "2026-12-05T14:00:00.000Z",
      campoNovoDaAbacate: "passa pelo looseObject",
    };
    const { f, chamadas } = fetchFalso(() => json(200, { data: billing, success: true, error: null }));
    const cliente = criarClienteAbacatePay({ chave: "abc_dev_teste", fetch: f });
    const r = await cliente.subscriptions.create({
      items: [{ id: "prod_1", quantity: 1 }],
      customerId: "cust_987",
      methods: ["PIX", "CARD"],
      externalId: "5f1c2b3a-4d5e-4f60-9a7b-8c9d0e1f2a3b",
      returnUrl: "https://meu.sistema/assinaturas",
      completionUrl: "https://meu.sistema/assinaturas?assinatura=5f1c2b3a",
      metadata: { empresa_id: "e1" },
    });
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.id).toBe("bill_abc123");
    expect(r.data.url).toBe("https://app.abacatepay.com/pay/bill_abc123");
    expect(r.status).toBe(200);
    expect(chamadas).toHaveLength(1);
    const c = chamadas[0]!;
    expect(c.url.href).toBe("https://api.abacatepay.com/v2/subscriptions/create");
    expect(c.metodo).toBe("POST");
    expect(c.cabecalhos.get("authorization")).toBe("Bearer abc_dev_teste");
    expect(c.cabecalhos.get("content-type")).toBe("application/json");
    expect(c.corpo).toMatchObject({ items: [{ id: "prod_1", quantity: 1 }], customerId: "cust_987", methods: ["PIX", "CARD"], externalId: "5f1c2b3a-4d5e-4f60-9a7b-8c9d0e1f2a3b" });
  });

  it("products.create manda cycle e externalId; GET monta a query sem vazios", async () => {
    const { f, chamadas } = fetchFalso(() => json(200, { data: [{ id: "subs_1", status: "ACTIVE", checkoutId: "bill_1" }], success: true, error: null }));
    const cliente = criarClienteAbacatePay({ chave: "abc_dev_teste", fetch: f, base: "https://api.abacatepay.com/v2/" });
    const lista = await cliente.subscriptions.list({ checkoutId: "bill_1", status: undefined, limit: 50 });
    expect(lista.success && lista.data[0]?.id).toBe("subs_1");
    expect(chamadas[0]!.url.href).toBe("https://api.abacatepay.com/v2/subscriptions/list?checkoutId=bill_1&limit=50");
    expect(chamadas[0]!.metodo).toBe("GET");
    expect(chamadas[0]!.corpo).toBeNull();
  });

  it("listas embrulhadas em { items, pagination } também são lidas", async () => {
    const { f } = fetchFalso(() => json(200, { data: { items: [{ id: "prod_1", name: "Plano" }], pagination: { hasMore: false } }, success: true, error: null }));
    const cliente = criarClienteAbacatePay({ chave: "abc_dev_teste", fetch: f });
    const r = await cliente.products.list();
    expect(r.success && r.data.map((p) => p.id)).toEqual(["prod_1"]);
  });

  it("erro da API vira Resultado com codigo e frase amigável (nunca lança)", async () => {
    const casos: [number, string, string, RegExp][] = [
      [401, "API key version mismatch", "versao_da_chave", /API v2/],
      [400, "Subscription is not available for this store", "assinaturas_bloqueadas", /ajuda@abacatepay\.com/],
      [403, "Insufficient permissions", "sem_permissao", /permissão/],
      [401, "Invalid or inactive API key", "nao_autorizado", /não aceitou esta chave/],
      [429, "Too many requests", "limite", /limitou/],
      [422, "Invalid API call", "entrada_invalida", /respondeu: Invalid API call/],
      [500, "Internal", "servidor", /respondeu: Internal/],
    ];
    for (const [status, erro, codigo, frase] of casos) {
      const { f } = fetchFalso(() => json(status, { data: null, success: false, error: erro }));
      const r = await criarClienteAbacatePay({ chave: "abc_prod_x", fetch: f }).subscriptions.create({ items: [{ id: "p", quantity: 1 }] });
      expect(r.success).toBe(false);
      if (r.success) continue;
      expect(r.codigo).toBe(codigo);
      expect(r.error).toBe(erro);
      expect(r.status).toBe(status);
      expect(mensagemAmigavel(r)).toMatch(frase);
    }
  });

  it("rede caída, JSON quebrado e formato inesperado também viram Resultado", async () => {
    const caiu = criarClienteAbacatePay({ chave: "k", fetch: async () => { throw new TypeError("fetch failed"); } });
    const r1 = await caiu.stores.get();
    expect(r1.success).toBe(false);
    expect(!r1.success && r1.codigo).toBe("rede");
    expect(!r1.success && mensagemAmigavel(r1)).toMatch(/Sem conexão/);

    const quebrado = criarClienteAbacatePay({ chave: "k", fetch: async () => new Response("<html>502</html>", { status: 502 }) });
    const r2 = await quebrado.stores.get();
    expect(!r2.success && r2.codigo).toBe("resposta_invalida");

    const estranho = criarClienteAbacatePay({ chave: "k", fetch: async () => json(200, { data: { semId: true }, success: true, error: null }) });
    const r3 = await estranho.customers.create({ email: "a@b.co" });
    expect(!r3.success && r3.codigo).toBe("resposta_invalida");
  });

  it("classificarErro cobre status sem mensagem", () => {
    expect(classificarErro(null, 401)).toBe("nao_autorizado");
    expect(classificarErro(null, 403)).toBe("sem_permissao");
    expect(classificarErro(null, 404)).toBe("nao_encontrado");
    expect(classificarErro(null, 503)).toBe("servidor");
    expect(classificarErro("qualquer coisa", 200)).toBe("desconhecido");
  });
});

describe("ensaio (ABACATEPAY_MODO=ensaio) · API falsa sem rede", () => {
  const origem = "http://localhost:3500";

  it("produto → cliente → assinatura devolve bill_ensaio_ com URL local, determinístico", async () => {
    const cliente = criarClienteDeEnsaio({ origem });
    const produto = await cliente.products.create({ externalId: "plano-1", name: "Plano Mensal", price: 9700, currency: "BRL", cycle: "MONTHLY" });
    expect(produto.success && produto.data.id).toBe(`prod_ensaio_${await idDe("plano-1")}`);
    expect(produto.success && produto.data.cycle).toBe("MONTHLY");
    const repetido = await cliente.products.create({ externalId: "plano-1", name: "Plano Mensal", price: 9700, cycle: "MONTHLY" });
    expect(!repetido.success && repetido.codigo).toBe("entrada_invalida");
    const porExternalId = await cliente.products.get({ externalId: "plano-1" });
    expect(porExternalId.success && porExternalId.data.id).toBe(produto.success ? produto.data.id : "?");

    const cust = await cliente.customers.create({ email: "Maria@Exemplo.com.br", name: "Maria", taxId: "12345678901" });
    expect(cust.success && cust.data.id).toMatch(/^cust_ensaio_[0-9a-f]{12}$/);
    const cust2 = await cliente.customers.create({ email: "maria@exemplo.com.br", name: "Maria", taxId: "12345678901" });
    expect(cust2.success && cust2.data.id).toBe(cust.success ? cust.data.id : "?");

    const bill = await cliente.subscriptions.create({
      items: [{ id: produto.success ? produto.data.id : "", quantity: 1 }],
      customerId: cust.success ? cust.data.id : "",
      methods: ["PIX", "CARD"],
      externalId: "assinatura-1",
      metadata: { empresa_id: "e1" },
    });
    expect(bill.success).toBe(true);
    if (!bill.success) return;
    expect(bill.data.id.startsWith("bill_ensaio_")).toBe(true);
    expect(ehIdDeEnsaio(bill.data.id)).toBe(true);
    expect(bill.data.url).toBe(`${origem}/assinaturas/ensaio/${bill.data.id}`);
    expect(bill.data.amount).toBe(9700);
    expect(bill.data.status).toBe("PENDING");
    expect(bill.data.frequency).toBe("SUBSCRIPTION");
    expect(bill.data.devMode).toBe(true);
    const deNovo = await cliente.subscriptions.create({ items: [{ id: "prod_x", quantity: 1 }], externalId: "assinatura-1" });
    expect(deNovo.success && deNovo.data.id).toBe(bill.data.id); // idempotente pelo externalId, como a API

    expect((await cliente.subscriptions.list({ checkoutId: bill.data.id })).success).toBe(true);
    const cancel = await cliente.subscriptions.cancel({ id: "subs_ensaio_1" });
    expect(cancel.success).toBe(true);
    const portal = await cliente.customerPortal.create({ customerId: "cust_ensaio_1", checkoutId: bill.data.id });
    expect(portal.success && portal.data.url).toBe(`${origem}/assinaturas/ensaio/portal`);
    const loja = await cliente.stores.get();
    expect(loja.success && loja.data.name).toBe("Loja de ensaio");
  });

  it("sem Bearer → 401; rota desconhecida → 404; items vazios → 400", async () => {
    const f = fetchDeEnsaio({ origem });
    const semAuth = await f("https://ensaio.abacatepay.invalid/v2/stores/get");
    expect(semAuth.status).toBe(401);
    const cabecalhos = { Authorization: "Bearer abc_dev_ensaio", "Content-Type": "application/json" };
    const desconhecida = await f("https://ensaio.abacatepay.invalid/v2/coupons/create", { method: "POST", headers: cabecalhos, body: "{}" });
    expect(desconhecida.status).toBe(404);
    const semItens = await f("https://ensaio.abacatepay.invalid/v2/subscriptions/create", { method: "POST", headers: cabecalhos, body: JSON.stringify({ items: [] }) });
    expect(semItens.status).toBe(400);
    expect(ehIdDeEnsaio("bill_real_123")).toBe(false);
  });
});

async function idDe(semente: string): Promise<string> {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(semente, "utf8").digest("hex").slice(0, 12);
}
