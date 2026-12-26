import { z } from "zod";
import {
  AssinaturaSchema,
  BASE_V2,
  CheckoutDaAssinaturaSchema,
  CheckoutSchema,
  ClienteSchema,
  ListaSchema,
  LojaSchema,
  PortalSchema,
  ProdutoSchema,
  WebhookSchema,
  type Assinatura,
  type BuscaDeAssinatura,
  type BuscaDeCheckout,
  type BuscaDeCliente,
  type BuscaDeProduto,
  type Checkout,
  type Cliente,
  type CodigoDeErro,
  type CriarAssinaturaEntrada,
  type CriarCheckoutEntrada,
  type CriarClienteEntrada,
  type CriarPortalEntrada,
  type CriarProdutoEntrada,
  type CriarWebhookEntrada,
  type ListaDeAssinaturas,
  type Loja,
  type Portal,
  type Produto,
  type Resultado,
  type Webhook,
} from "./tipos";

// Cliente tipado da API v2 (fetch + zod). Nenhuma chamada lança: tudo resolve num
// `Resultado` { success, data, error, status, codigo }. O `fetch` é injetável (testes,
// ensaio sem rede). Envelope da AbacatePay: { data, success, error }.

export interface OpcoesDoCliente {
  /** abc_dev_… (Modo Teste) ou abc_prod_… (produção). O ambiente é da chave; não há URL de sandbox. */
  chave: string;
  base?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

type Query = Record<string, string | number | boolean | null | undefined>;

function falha(codigo: CodigoDeErro, mensagem: string, status: number | null): Resultado<never> {
  return { success: false, data: null, error: mensagem, status, codigo };
}

/** Classifica a mensagem/status da AbacatePay numa classe de erro conhecida. */
export function classificarErro(mensagem: string | null, status: number | null): CodigoDeErro {
  const m = (mensagem ?? "").toLowerCase();
  if (/version mismatch/.test(m)) return "versao_da_chave";
  if (/not available for this store/.test(m)) return "assinaturas_bloqueadas";
  if (/insufficient permissions/.test(m)) return "sem_permissao";
  if (/unauthorized|invalid or inactive api key|api key has expired|not whitelisted/.test(m)) return "nao_autorizado";
  if (status === 401) return "nao_autorizado";
  if (status === 403) return "sem_permissao";
  if (status === 429) return "limite";
  if (status === 404) return "nao_encontrado";
  if (status === 400 || status === 422) return "entrada_invalida";
  if (status !== null && status >= 500) return "servidor";
  return "desconhecido";
}

/** Frase para a tela (docs/UX.md §6) a partir de um Resultado que falhou. */
export function mensagemAmigavel(resultado: { success: false; error: string; codigo: CodigoDeErro }): string {
  switch (resultado.codigo) {
    case "versao_da_chave":
      return "A AbacatePay respondeu 'version mismatch': a chave precisa ser da API v2.";
    case "assinaturas_bloqueadas":
      return "A AbacatePay ainda não liberou assinaturas para a sua conta em produção. Peça a liberação em ajuda@abacatepay.com (menu Assinaturas) ou use uma chave de teste (abc_dev_) enquanto isso.";
    case "sem_permissao":
      return "A chave da AbacatePay não tem a permissão necessária. Crie outra com Produto, Cliente e Assinatura em criar e ler.";
    case "nao_autorizado":
      return "A AbacatePay não aceitou esta chave. Confira se copiou inteira e se ela está ativa.";
    case "limite":
      return "A AbacatePay limitou as chamadas por um instante. Tente de novo.";
    case "rede":
      return "Sem conexão com a AbacatePay agora. Tentar de novo?";
    case "resposta_invalida":
      return "A AbacatePay respondeu num formato inesperado. Tente de novo; se continuar, avise o suporte.";
    case "nao_encontrado":
      return "A AbacatePay não encontrou este registro.";
    default:
      return `A AbacatePay respondeu: ${resultado.error}`;
  }
}

export function criarClienteAbacatePay(opcoes: OpcoesDoCliente) {
  const base = (opcoes.base ?? BASE_V2).replace(/\/+$/, "");
  const timeoutMs = opcoes.timeoutMs ?? 30_000;
  const chamarFetch: typeof fetch = (entrada, init) => (opcoes.fetch ?? globalThis.fetch)(entrada, init);

  async function chamar<T>(
    metodo: "GET" | "POST",
    caminho: string,
    args: { corpo?: unknown; query?: Query; schema: z.ZodType<T>; lista?: boolean },
  ): Promise<Resultado<T>> {
    const url = new URL(`${base}${caminho}`);
    for (const [k, v] of Object.entries(args.query ?? {})) {
      if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
    }
    let resposta: Response;
    try {
      resposta = await chamarFetch(url.toString(), {
        method: metodo,
        headers: {
          Authorization: `Bearer ${opcoes.chave}`,
          Accept: "application/json",
          ...(args.corpo !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: args.corpo !== undefined ? JSON.stringify(args.corpo) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (erro) {
      return falha("rede", erro instanceof Error ? erro.message : "falha de rede", null);
    }

    const texto = await resposta.text().catch(() => "");
    let json: unknown = null;
    if (texto) {
      try {
        json = JSON.parse(texto);
      } catch {
        return falha("resposta_invalida", `resposta não é JSON (HTTP ${resposta.status})`, resposta.status);
      }
    }
    const envelope = json && typeof json === "object" && !Array.isArray(json) ? (json as Record<string, unknown>) : {};
    const erroDaApi =
      typeof envelope.error === "string"
        ? envelope.error
        : envelope.error && typeof envelope.error === "object" && typeof (envelope.error as { message?: unknown }).message === "string"
          ? ((envelope.error as { message: string }).message)
          : null;
    if (!resposta.ok || envelope.success === false || erroDaApi) {
      const mensagem = erroDaApi ?? `HTTP ${resposta.status}`;
      return falha(classificarErro(mensagem, resposta.status), mensagem, resposta.status);
    }

    let dados: unknown = "data" in envelope ? envelope.data : json;
    if (args.lista && !Array.isArray(dados)) {
      // listas podem vir como { items, pagination } ou { data, pagination }
      const d = dados && typeof dados === "object" ? (dados as Record<string, unknown>) : {};
      dados = Array.isArray(d.items) ? d.items : Array.isArray(d.data) ? d.data : [];
    }
    const lido = args.schema.safeParse(dados);
    if (!lido.success) return falha("resposta_invalida", `resposta fora do formato esperado em ${caminho}`, resposta.status);
    return { success: true, data: lido.data, error: null, status: resposta.status };
  }

  return {
    products: {
      /** PRODUCT:CREATE · `cycle` MONTHLY|ANNUALLY faz o produto ser de assinatura; `externalId` único. */
      create: (entrada: CriarProdutoEntrada): Promise<Resultado<Produto>> => chamar("POST", "/products/create", { corpo: entrada, schema: ProdutoSchema }),
      list: (busca: BuscaDeProduto = {}): Promise<Resultado<Produto[]>> => chamar("GET", "/products/list", { query: busca, schema: ListaSchema(ProdutoSchema), lista: true }),
      get: (busca: BuscaDeProduto): Promise<Resultado<Produto>> => chamar("GET", "/products/get", { query: busca, schema: ProdutoSchema }),
    },
    customers: {
      /** CUSTOMER:CREATE · upsert por taxId → email → cellphone; não tem externalId. */
      create: (entrada: CriarClienteEntrada): Promise<Resultado<Cliente>> => chamar("POST", "/customers/create", { corpo: entrada, schema: ClienteSchema }),
      list: (busca: BuscaDeCliente = {}): Promise<Resultado<Cliente[]>> => chamar("GET", "/customers/list", { query: busca, schema: ListaSchema(ClienteSchema), lista: true }),
    },
    checkouts: {
      /** CHECKOUT:CREATE · cobrança avulsa (o Studio usa; aqui fica pela cópia literal). */
      create: (entrada: CriarCheckoutEntrada): Promise<Resultado<Checkout>> => chamar("POST", "/checkouts/create", { corpo: entrada, schema: CheckoutSchema }),
      get: (busca: BuscaDeCheckout): Promise<Resultado<Checkout>> => chamar("GET", "/checkouts/get", { query: busca, schema: CheckoutSchema }),
    },
    subscriptions: {
      /** SUBSCRIPTION:CREATE · devolve um Billing bill_… com `url`; a subs_… nasce após o 1º pagamento. */
      create: (entrada: CriarAssinaturaEntrada): Promise<Resultado<Checkout>> => chamar("POST", "/subscriptions/create", { corpo: entrada, schema: CheckoutDaAssinaturaSchema }),
      get: (busca: BuscaDeAssinatura): Promise<Resultado<Assinatura>> => chamar("GET", "/subscriptions/get", { query: busca, schema: AssinaturaSchema }),
      /** `?checkoutId=bill_…` acha a subs_ de um checkout; `status=` filtra. */
      list: (busca: ListaDeAssinaturas = {}): Promise<Resultado<Assinatura[]>> => chamar("GET", "/subscriptions/list", { query: busca, schema: ListaSchema(AssinaturaSchema), lista: true }),
      /** Imediato e irreversível. */
      cancel: (entrada: { id: string }): Promise<Resultado<unknown>> => chamar("POST", "/subscriptions/cancel", { corpo: entrada, schema: z.unknown() }),
    },
    customerPortal: {
      /** Portal do assinante (ver pagamentos, trocar cartão, cancelar no fim do ciclo). Só após o 1º pagamento. */
      create: (entrada: CriarPortalEntrada): Promise<Resultado<Portal>> => chamar("POST", "/customer-portal/create", { corpo: entrada, schema: PortalSchema }),
    },
    webhooks: {
      /** WEBHOOK:CREATE · a publicação (frente 6) registra o webhook do sistema por aqui quando a chave permite. */
      create: (entrada: CriarWebhookEntrada): Promise<Resultado<Webhook>> => chamar("POST", "/webhooks/create", { corpo: entrada, schema: WebhookSchema }),
    },
    stores: {
      /** STORE:READ · prova que a chave vale (a tela Conexões valida com isto). */
      get: (): Promise<Resultado<Loja>> => chamar("GET", "/stores/get", { schema: LojaSchema }),
    },
  };
}

export type ClienteAbacatePay = ReturnType<typeof criarClienteAbacatePay>;
