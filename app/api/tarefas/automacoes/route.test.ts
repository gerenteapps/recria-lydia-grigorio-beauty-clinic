import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// POST /api/tarefas/automacoes (job recria-automacoes da 0007): 503 sem segredo, 401 com o
// errado, 202 com o certo (e a rodada do motor fica para depois da resposta), 405 em GET.

const agendadas: (() => unknown)[] = [];
vi.mock("next/server", () => ({
  after: (tarefa: () => unknown) => {
    agendadas.push(tarefa);
  },
  NextResponse: { json: (corpo: unknown, init?: ResponseInit) => Response.json(corpo, init) },
}));

const rodar = vi.fn(async (opcoes: { motivo: string }) => ({ motivo: opcoes.motivo, pulou: false, eventos: 1, execucoes: 1, parados: 0, pausadas: 0, ms: 5 }));
vi.mock("@/lib/automacoes/motor", () => ({ motorPadrao: async () => ({ rodar }) }));
let ligado = true;
vi.mock("@/lib/recria/config", () => ({ moduloLigado: (id: string) => id === "automacoes" && ligado }));

const { POST, GET } = await import("./route");
const SEGREDO = "segredo-das-tarefas-com-mais-de-16";

function pedido(autorizacao?: string): Request {
  return new Request("http://localhost:3500/api/tarefas/automacoes", { method: "POST", headers: autorizacao ? { authorization: autorizacao } : {} });
}

beforeEach(() => {
  agendadas.length = 0;
  rodar.mockClear();
  ligado = true;
  vi.stubEnv("TAREFAS_SEGREDO", SEGREDO);
  vi.spyOn(console, "info").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/tarefas/automacoes", () => {
  it("503 sem TAREFAS_SEGREDO (ou com menos de 16 caracteres), antes de olhar o Bearer", async () => {
    vi.stubEnv("TAREFAS_SEGREDO", "");
    expect((await POST(pedido(`Bearer ${SEGREDO}`))).status).toBe(503);
    vi.stubEnv("TAREFAS_SEGREDO", "curto-demais");
    expect((await POST(pedido("Bearer curto-demais"))).status).toBe(503);
    expect(agendadas).toHaveLength(0);
  });

  it("401 sem Bearer ou com o segredo errado; nada é agendado", async () => {
    expect((await POST(pedido())).status).toBe(401);
    expect((await POST(pedido("Bearer outro-segredo-qualquer-123"))).status).toBe(401);
    expect((await POST(pedido(SEGREDO))).status).toBe(401);
    expect(agendadas).toHaveLength(0);
  });

  it("202 {ok, agendado} com o Bearer certo; o motor roda no after() com motivo pg_cron", async () => {
    const r = await POST(pedido(`Bearer ${SEGREDO}`));
    expect(r.status).toBe(202);
    expect(await r.json()).toEqual({ ok: true, agendado: true });
    expect(rodar).not.toHaveBeenCalled();
    expect(agendadas).toHaveLength(1);
    await agendadas[0]!();
    expect(rodar).toHaveBeenCalledWith({ motivo: "pg_cron" });
  });

  it("módulo desligado no config: responde 202 mas não roda o motor", async () => {
    ligado = false;
    expect((await POST(pedido(`Bearer ${SEGREDO}`))).status).toBe(202);
    await agendadas[0]!();
    expect(rodar).not.toHaveBeenCalled();
  });

  it("GET → 405 com Allow: POST", async () => {
    const r = GET();
    expect(r.status).toBe(405);
    expect(r.headers.get("allow")).toBe("POST");
  });
});
