import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { criarClienteAbacatePay } from "@/lib/abacatepay/cliente";
import { conciliar, type DepsDaConciliacao } from "@/modulos/assinaturas/conciliar";

// POST /api/tarefas/assinaturas (job recria-assinaturas da 0007): 503/401/202/405 e a
// conciliação com o Supabase e a AbacatePay falsos.

const agendadas: (() => unknown)[] = [];
vi.mock("next/server", () => ({
  after: (tarefa: () => unknown) => {
    agendadas.push(tarefa);
  },
  NextResponse: { json: (corpo: unknown, init?: ResponseInit) => Response.json(corpo, init) },
}));

type Chamada = { nome: string; args: Record<string, unknown> };

/** Supabase falso: rpc registra a chamada; from(...).select()...limit() resolve com `pendentes`. */
function adminFalso(pendentes: { id: string; abacatepay_checkout_id: string }[] = [], conciliado = { atrasadas: 2, encerradas: 1 }) {
  const chamadas: Chamada[] = [];
  const filtros: string[] = [];
  const consulta: Record<string, unknown> = {};
  for (const metodo of ["select", "eq", "not", "order", "limit"]) {
    consulta[metodo] = (...args: unknown[]) => {
      filtros.push(`${metodo}(${args.map(String).join(",")})`);
      return consulta;
    };
  }
  consulta.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: pendentes, error: null }).then(ok);
  const admin = {
    rpc: vi.fn(async (nome: string, args: Record<string, unknown>) => {
      chamadas.push({ nome, args });
      if (nome === "conciliar_assinaturas") return { data: conciliado, error: null };
      return { data: null, error: null };
    }),
    from: vi.fn(() => consulta),
  };
  return { admin: admin as unknown as DepsDaConciliacao["admin"] & typeof admin, chamadas, filtros };
}

const banco = adminFalso();
vi.mock("@/lib/supabase/admin", () => ({ criarClienteAdmin: () => banco.admin }));

const { POST, GET } = await import("./route");
const SEGREDO = "segredo-das-tarefas-com-mais-de-16";

function pedido(autorizacao?: string): Request {
  return new Request("http://localhost:3500/api/tarefas/assinaturas", { method: "POST", headers: autorizacao ? { authorization: autorizacao } : {} });
}

beforeEach(() => {
  agendadas.length = 0;
  banco.chamadas.length = 0;
  vi.stubEnv("TAREFAS_SEGREDO", SEGREDO);
  vi.stubEnv("ABACATEPAY_MODO", "");
  vi.stubEnv("ABACATEPAY_API_KEY", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/tarefas/assinaturas", () => {
  it("503 sem TAREFAS_SEGREDO ou com menos de 16 caracteres", async () => {
    vi.stubEnv("TAREFAS_SEGREDO", "");
    expect((await POST(pedido(`Bearer ${SEGREDO}`))).status).toBe(503);
    vi.stubEnv("TAREFAS_SEGREDO", "curto");
    expect((await POST(pedido("Bearer curto"))).status).toBe(503);
    expect(agendadas).toHaveLength(0);
  });

  it("401 sem Authorization ou com o segredo errado", async () => {
    expect((await POST(pedido())).status).toBe(401);
    expect((await POST(pedido(`Bearer ${SEGREDO}x`))).status).toBe(401);
    expect(agendadas).toHaveLength(0);
  });

  it("202 { ok, agendado } e concilia no after(): conciliar_assinaturas com 3 dias de carência", async () => {
    const r = await POST(pedido(`Bearer ${SEGREDO}`));
    expect(r.status).toBe(202);
    expect(await r.json()).toEqual({ ok: true, agendado: true });
    expect(agendadas).toHaveLength(1);
    await agendadas[0]?.();
    expect(banco.chamadas).toEqual([{ nome: "conciliar_assinaturas", args: { p_carencia_dias: 3 } }]);
  });

  it("GET → 405", () => {
    const r = GET();
    expect(r.status).toBe(405);
    expect(r.headers.get("allow")).toBe("POST");
  });
});

describe("conciliar · pendentes com checkout perguntam à AbacatePay (subscriptions/list?checkoutId=)", () => {
  function abacatepayFalsa(respostas: Record<string, { status: number; corpo: unknown }>) {
    const urls: string[] = [];
    const fetchFalso: typeof fetch = async (entrada) => {
      const url = new URL(String(entrada));
      urls.push(`${url.pathname}?${url.searchParams.toString()}`);
      const r = respostas[url.searchParams.get("checkoutId") ?? ""] ?? { status: 200, corpo: { data: [], success: true, error: null } };
      return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
    };
    return { cliente: criarClienteAbacatePay({ chave: "abc_dev_teste", fetch: fetchFalso }), urls };
  }

  it("ACTIVE → ativar_assinatura com a subs_; todas CANCELLED → cancelar_assinatura NOW; vazia → nada", async () => {
    const { admin, chamadas, filtros } = adminFalso([
      { id: "a1", abacatepay_checkout_id: "bill_ativa" },
      { id: "a2", abacatepay_checkout_id: "bill_cancelada" },
      { id: "a3", abacatepay_checkout_id: "bill_sem_nada" },
    ]);
    const { cliente, urls } = abacatepayFalsa({
      bill_ativa: { status: 200, corpo: { data: [{ id: "subs_1", status: "ACTIVE", frequency: "MONTHLY" }], success: true, error: null } },
      bill_cancelada: { status: 200, corpo: { data: [{ id: "subs_2", status: "CANCELLED", cancelledDueTo: "PAYMENT_FAILED" }], success: true, error: null } },
    });
    const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const resumo = await conciliar({ admin, abacatepay: cliente, log });
    expect(resumo).toMatchObject({ atrasadas: 2, encerradas: 1, pendentes_consultadas: 3, ativadas: 1, canceladas: 1, erros: [] });
    expect(urls[0]).toBe("/v2/subscriptions/list?checkoutId=bill_ativa&limit=10");
    expect(chamadas).toContainEqual({ nome: "ativar_assinatura", args: { p_assinatura_id: "a1", p_abacatepay_assinatura_id: "subs_1", p_frequencia: "MONTHLY" } });
    expect(chamadas).toContainEqual({ nome: "cancelar_assinatura", args: { p_assinatura_id: "a2", p_policy: "NOW", p_motivo: "PAYMENT_FAILED" } });
    expect(filtros).toContain("eq(status,pendente)");
    expect(filtros).toContain("limit(50)");
  });

  it("chave recusada (401) para o lote na primeira e registra o erro", async () => {
    const { admin } = adminFalso([
      { id: "a1", abacatepay_checkout_id: "bill_1" },
      { id: "a2", abacatepay_checkout_id: "bill_2" },
    ]);
    const { cliente, urls } = abacatepayFalsa({ bill_1: { status: 401, corpo: { data: null, success: false, error: "API key version mismatch" } } });
    const resumo = await conciliar({ admin, abacatepay: cliente, log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } });
    expect(urls).toHaveLength(1);
    expect(resumo.erros[0]).toContain("version mismatch");
    expect(resumo.ativadas).toBe(0);
  });

  it("sem chave da AbacatePay só roda a parte do banco", async () => {
    const { admin, chamadas } = adminFalso([{ id: "a1", abacatepay_checkout_id: "bill_1" }]);
    const resumo = await conciliar({ admin, abacatepay: null, log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } });
    expect(resumo.pendentes_consultadas).toBe(0);
    expect(chamadas.map((c) => c.nome)).toEqual(["conciliar_assinaturas"]);
  });
});
