import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assinarCorpo } from "@/lib/abacatepay/assinatura";
import { eventoDeEnsaio } from "@/lib/abacatepay/ensaio";
import { SEGREDO_DE_ENSAIO } from "@/modulos/assinaturas/webhook";

// Rota /api/webhooks/abacatepay de ponta a ponta, com o Supabase falso (as duas RPCs em
// memória, idempotentes por id_externo como a 0006) e o after() capturado. Os corpos são
// as fixtures dos webhooks reais da AbacatePay v2 (lib/abacatepay/fixtures).

const agendadas: (() => unknown)[] = [];
vi.mock("next/server", () => ({
  after: (tarefa: () => unknown) => {
    agendadas.push(tarefa);
  },
  NextResponse: { json: (corpo: unknown, init?: ResponseInit) => Response.json(corpo, init) },
}));

interface EventoGuardado {
  id: string;
  status: string;
  corpo: Record<string, unknown>;
}
const banco = { eventos: new Map<string, EventoGuardado>(), aplicados: [] as string[], falharRegistro: false };
const rpc = vi.fn(async (nome: string, args: Record<string, unknown>) => {
  if (nome === "registrar_evento_abacatepay") {
    if (banco.falharRegistro) return { data: null, error: { message: "banco fora" } };
    const chave = String(args.p_id_externo);
    const atual = banco.eventos.get(chave);
    if (atual) return { data: { inserido: false, id: atual.id, status: atual.status }, error: null };
    const novo = { id: `evento-${banco.eventos.size + 1}`, status: String(args.p_status), corpo: args.p_corpo as Record<string, unknown> };
    banco.eventos.set(chave, novo);
    return { data: { inserido: true, id: novo.id, status: novo.status }, error: null };
  }
  if (nome === "aplicar_evento_assinatura") {
    const e = banco.eventos.get(String(args.p_id_externo));
    if (!e) return { data: { situacao: "erro", detalhe: "evento não encontrado" }, error: null };
    if (e.status === "processado") return { data: { situacao: "duplicado" }, error: null };
    e.status = "processado";
    banco.aplicados.push(String(args.p_id_externo));
    return { data: { situacao: "processado", detalhe: `aplicado ${String(e.corpo.event)}`, tipo: e.corpo.event, assinatura_id: null, empresa_id: null }, error: null };
  }
  return { data: null, error: { message: `rpc desconhecida ${nome}` } };
});
vi.mock("@/lib/supabase/admin", () => ({ criarClienteAdmin: () => ({ rpc, from: vi.fn() }) }));

const { POST, GET } = await import("./route");

const pasta = join(import.meta.dirname, "..", "..", "..", "..", "lib", "abacatepay", "fixtures");
const fixture = (nome: string) => readFileSync(join(pasta, `${nome}.json`), "utf8");
const SEGREDO = "segredo-do-webhook-de-teste-com-32-caracteres";

function pedido(corpo: string, opcoes: { segredo?: string | null; viaQuery?: boolean; cabecalhos?: Record<string, string> } = {}): Request {
  const segredo = opcoes.segredo === undefined ? SEGREDO : opcoes.segredo;
  const url = new URL("http://localhost:3500/api/webhooks/abacatepay");
  const cabecalhos: Record<string, string> = { "content-type": "application/json", ...opcoes.cabecalhos };
  if (segredo && opcoes.viaQuery) url.searchParams.set("webhookSecret", segredo);
  else if (segredo) cabecalhos["x-webhook-secret"] = segredo;
  return new Request(url, { method: "POST", headers: cabecalhos, body: corpo });
}

beforeEach(() => {
  banco.eventos.clear();
  banco.aplicados.length = 0;
  banco.falharRegistro = false;
  agendadas.length = 0;
  rpc.mockClear();
  vi.stubEnv("ABACATEPAY_WEBHOOK_SEGREDO", SEGREDO);
  vi.stubEnv("WEBHOOKS_SINCRONO", "1");
  vi.stubEnv("ABACATEPAY_MODO", "");
  vi.stubEnv("ABACATEPAY_API_KEY", "");
  vi.stubEnv("ABACATEPAY_CHAVE_PUBLICA", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/webhooks/abacatepay · respostas", () => {
  it("503 sem ABACATEPAY_WEBHOOK_SEGREDO, antes de ler o corpo", async () => {
    vi.stubEnv("ABACATEPAY_WEBHOOK_SEGREDO", "");
    const req = pedido(fixture("subscription-completed"));
    const r = await POST(req);
    expect(r.status).toBe(503);
    expect(req.bodyUsed).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("503 com segredo curto demais (< 16) também", async () => {
    vi.stubEnv("ABACATEPAY_WEBHOOK_SEGREDO", "curto");
    expect((await POST(pedido(fixture("subscription-completed"), { segredo: "curto" }))).status).toBe(503);
  });

  it("413 pelo content-length declarado e pelo corpo real acima de 256 KB", async () => {
    const declarado = pedido("{}", { cabecalhos: { "content-length": String(300 * 1024) } });
    expect((await POST(declarado)).status).toBe(413);
    const grande = JSON.stringify({ id: "log_x", event: "subscription.completed", data: { lixo: "x".repeat(300 * 1024) } });
    expect((await POST(pedido(grande))).status).toBe(413);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("401 sem segredo, com segredo errado e com assinatura HMAC errada", async () => {
    const corpo = fixture("subscription-completed");
    expect((await POST(pedido(corpo, { segredo: null }))).status).toBe(401);
    expect((await POST(pedido(corpo, { segredo: `${SEGREDO}x` }))).status).toBe(401);
    vi.stubEnv("ABACATEPAY_CHAVE_PUBLICA", "chave-publica-da-abacatepay-de-teste");
    expect((await POST(pedido(corpo))).status).toBe(401);
    expect((await POST(pedido(corpo, { cabecalhos: { "x-webhook-signature": assinarCorpo(corpo, "outra-chave") } }))).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("aceita o segredo pela query ?webhookSecret= e a assinatura HMAC certa", async () => {
    const corpo = fixture("subscription-completed");
    vi.stubEnv("ABACATEPAY_CHAVE_PUBLICA", "chave-publica-da-abacatepay-de-teste");
    const r = await POST(pedido(corpo, { viaQuery: true, cabecalhos: { "x-webhook-signature": assinarCorpo(corpo, "chave-publica-da-abacatepay-de-teste") } }));
    expect(r.status).toBe(200);
  });

  it("400 para JSON quebrado e para JSON sem event", async () => {
    expect((await POST(pedido("{nao é json"))).status).toBe(400);
    const r = await POST(pedido(JSON.stringify({ id: "log_sem_evento", data: {} })));
    expect(r.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("503 quando o banco não grava (a AbacatePay tenta de novo); nunca 410", async () => {
    banco.falharRegistro = true;
    const r = await POST(pedido(fixture("subscription-completed")));
    expect(r.status).toBe(503);
  });

  it("GET → 405", async () => {
    const r = GET();
    expect(r.status).toBe(405);
    expect(r.headers.get("allow")).toBe("POST");
  });
});

describe("POST /api/webhooks/abacatepay · eventos reais e idempotência", () => {
  it("subscription.completed → 200 processado; repetir → duplicado: true sem aplicar de novo", async () => {
    const corpo = fixture("subscription-completed");
    const r1 = await POST(pedido(corpo));
    expect(r1.status).toBe(200);
    const j1 = await r1.json();
    expect(j1).toMatchObject({ ok: true, duplicado: false, situacao: "processado" });
    expect(typeof j1.id).toBe("string");

    const r2 = await POST(pedido(corpo));
    expect(r2.status).toBe(200);
    expect(await r2.json()).toMatchObject({ ok: true, id: j1.id, duplicado: true, situacao: "duplicado" });
    expect(banco.aplicados).toEqual(["log_sub_completed_7f3a9c1e"]);

    // O corpo gravado é o evento original (a RPC lê data.checkout.externalId dele)
    const registrar = rpc.mock.calls.find(([nome]) => nome === "registrar_evento_abacatepay");
    const args = registrar?.[1] as { p_corpo: { data: { checkout: { externalId: string } } }; p_hash: string; p_tipo: string; p_dev_mode: boolean };
    expect(args.p_corpo.data.checkout.externalId).toBe("5f1c2b3a-4d5e-4f60-9a7b-8c9d0e1f2a3b");
    expect(args.p_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(args.p_tipo).toBe("subscription.completed");
    expect(args.p_dev_mode).toBe(true);
  });

  it.each([
    ["subscription-renewed", "subscription.renewed"],
    ["subscription-payment-failed", "subscription.payment_failed"],
    ["subscription-cancelled-next-cycle", "subscription.cancelled"],
    ["subscription-cancelled-now", "subscription.cancelled"],
    ["subscription-trial-started", "subscription.trial_started"],
  ])("%s → 200 processado (RPC aplica %s)", async (nome, evento) => {
    const r = await POST(pedido(fixture(nome)));
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j).toMatchObject({ ok: true, duplicado: false, situacao: "processado" });
    expect(String(j.detalhe)).toContain(evento);
  });

  it("cancelled com NEXT_CYCLE chega à RPC com a política (ela mantém o acesso até o fim do ciclo)", async () => {
    await POST(pedido(fixture("subscription-cancelled-next-cycle")));
    const registrar = rpc.mock.calls.find(([nome]) => nome === "registrar_evento_abacatepay");
    const corpo = (registrar?.[1] as { p_corpo: { data: { subscription: { cancelPolicy: string } } } }).p_corpo;
    expect(corpo.data.subscription.cancelPolicy).toBe("NEXT_CYCLE");
  });

  it("checkout.completed com frequency SUBSCRIPTION → 200 ignorado, sem aplicar (senão contaria duas vezes)", async () => {
    const r = await POST(pedido(fixture("checkout-completed-subscription")));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, duplicado: false, situacao: "ignorado" });
    const registrar = rpc.mock.calls.find(([nome]) => nome === "registrar_evento_abacatepay");
    expect((registrar?.[1] as { p_status: string }).p_status).toBe("ignorado");
    expect(rpc.mock.calls.some(([nome]) => nome === "aplicar_evento_assinatura")).toBe(false);
  });

  it("checkout.completed avulso e billing.paid (v1) → ignorados pelo módulo, mas registrados", async () => {
    for (const nome of ["checkout-completed-pix", "billing-paid-v1"]) {
      const r = await POST(pedido(fixture(nome)));
      expect(r.status).toBe(200);
      expect((await r.json()).situacao).toBe("ignorado");
    }
    expect(banco.eventos.size).toBe(2);
    expect(banco.aplicados).toEqual([]);
  });

  it("devMode numa conta de produção (abc_prod_) → ignorado", async () => {
    vi.stubEnv("ABACATEPAY_API_KEY", "abc_prod_chave_de_teste_qualquer");
    const r = await POST(pedido(fixture("subscription-completed")));
    expect(await r.json()).toMatchObject({ situacao: "ignorado" });
    expect(banco.aplicados).toEqual([]);
  });

  it("sem WEBHOOKS_SINCRONO responde recebido e aplica no after()", async () => {
    vi.stubEnv("WEBHOOKS_SINCRONO", "");
    const r = await POST(pedido(fixture("subscription-renewed")));
    expect(await r.json()).toMatchObject({ ok: true, situacao: "recebido" });
    expect(banco.aplicados).toEqual([]);
    expect(agendadas).toHaveLength(1);
    await agendadas[0]?.();
    expect(banco.aplicados).toEqual(["log_sub_renewed_2b8d4e6f"]);
  });
});

describe("ensaio (ABACATEPAY_MODO=ensaio) · o Simular pagamento", () => {
  it("sem segredo no ambiente aceita o segredo de ensaio e processa o subscription.completed montado", async () => {
    vi.stubEnv("ABACATEPAY_WEBHOOK_SEGREDO", "");
    vi.stubEnv("ABACATEPAY_MODO", "ensaio");
    const corpo = JSON.stringify(
      eventoDeEnsaio({ assinaturaId: "5f1c2b3a-4d5e-4f60-9a7b-8c9d0e1f2a3b", checkoutId: "bill_ensaio_0123456789ab", valorCentavos: 9700, ciclo: "MONTHLY", semente: "fixa" }),
    );
    const r = await POST(pedido(corpo, { segredo: SEGREDO_DE_ENSAIO }));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, situacao: "processado" });
    // O mesmo clique repetido (mesma semente) não paga duas vezes
    expect(await (await POST(pedido(corpo, { segredo: SEGREDO_DE_ENSAIO }))).json()).toMatchObject({ duplicado: true });
  });

  it("fora do ensaio, o segredo de ensaio não vale", async () => {
    vi.stubEnv("ABACATEPAY_WEBHOOK_SEGREDO", "");
    expect((await POST(pedido("{}", { segredo: SEGREDO_DE_ENSAIO }))).status).toBe(503);
  });
});
