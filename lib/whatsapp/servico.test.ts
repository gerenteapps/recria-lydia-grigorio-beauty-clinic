import { describe, expect, it, vi } from "vitest";
import { emBaloes, montarHistorico, textoParaAIa } from "./ia/historico";
import { custoEmDolar } from "./ia/precos";
import { motivoParaNaoResponder } from "./ia/turno";
import { montarTextoDoLembrete, motivoParaNaoMandar, type ConfigDosLembretes } from "./lembretes";
import { tratarWebhookWhatsapp, type DependenciasDoWebhook } from "./receber";

const TOKEN = "tok-da-instancia-123";

function deps(extra: Partial<DependenciasDoWebhook> = {}) {
  const tarefas: (() => Promise<void>)[] = [];
  const d: DependenciasDoWebhook = {
    token: TOKEN,
    registrar: vi.fn(async () => ({ leadId: "lead-1", mensagemId: "msg-1", leadNovo: true, repetida: false })),
    atualizarStatus: vi.fn(async () => 2),
    atualizarConexao: vi.fn(async () => undefined),
    agendar: (t) => tarefas.push(t),
    guardarMidia: vi.fn(async () => undefined),
    aoReceberDoLead: vi.fn(async () => undefined),
    ...extra,
  };
  return { d, tarefas, rodar: async () => Promise.all(tarefas.map((t) => t())) };
}

const pedido = (corpo: unknown) => new Request("https://x/api/webhooks/whatsapp", { method: "POST", body: typeof corpo === "string" ? corpo : JSON.stringify(corpo) });
const mensagem = (m: Record<string, unknown>, token = TOKEN) => ({ EventType: "messages", token, instanceName: "recria-x", message: { chatid: "5531977776666@s.whatsapp.net", messageid: "ID1", messageType: "Conversation", text: "Oi", ...m } });

describe("webhook do WhatsApp", () => {
  it("sem token configurado → 503; token errado → 401; JSON ruim → 400; corpo grande → 413", async () => {
    expect((await tratarWebhookWhatsapp(pedido(mensagem({})), deps({ token: null }).d)).status).toBe(503);
    expect((await tratarWebhookWhatsapp(pedido(mensagem({}, "outro")), deps().d)).status).toBe(401);
    expect((await tratarWebhookWhatsapp(pedido({ EventType: "messages" }), deps().d)).status).toBe(401);
    expect((await tratarWebhookWhatsapp(pedido("{x"), deps().d)).status).toBe(400);
    expect((await tratarWebhookWhatsapp(pedido(`{"a":"${"x".repeat(600 * 1024)}"}`), deps().d)).status).toBe(413);
  });

  it("mensagem do lead: grava antes de responder; mídia e IA depois", async () => {
    const { d, rodar } = deps();
    const r = await tratarWebhookWhatsapp(pedido(mensagem({ messageType: "AudioMessage", text: "" })), d);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, mensagem: "msg-1", lead: "lead-1", lead_novo: true });
    expect(d.registrar).toHaveBeenCalledWith(expect.objectContaining({ telefone: "5531977776666", tipoDaMensagem: "audio", temMidia: true, direcao: "entrada" }));
    expect(d.guardarMidia).not.toHaveBeenCalled();
    await rodar();
    expect(d.guardarMidia).toHaveBeenCalledWith("msg-1");
    expect(d.aoReceberDoLead).toHaveBeenCalledWith("lead-1");
  });

  it("repetida não agenda nada; eco do envio pela API é ignorado; saída do celular não chama a IA", async () => {
    const rep = deps({ registrar: vi.fn(async () => ({ leadId: "l", mensagemId: "m", leadNovo: false, repetida: true })) });
    await tratarWebhookWhatsapp(pedido(mensagem({})), rep.d);
    expect(rep.tarefas).toHaveLength(0);
    const eco = deps();
    expect(await (await tratarWebhookWhatsapp(pedido(mensagem({ fromMe: true, wasSentByApi: true })), eco.d)).json()).toMatchObject({ ignorado: "eco do envio pela API" });
    expect(eco.d.registrar).not.toHaveBeenCalled();
    const celular = deps();
    await tratarWebhookWhatsapp(pedido(mensagem({ fromMe: true })), celular.d);
    await celular.rodar();
    expect(celular.d.aoReceberDoLead).not.toHaveBeenCalled();
  });

  it("recibo e conexão; falha ao gravar → 500 (a UAZAPI manda de novo; a gravação é idempotente)", async () => {
    const { d } = deps();
    const r = await tratarWebhookWhatsapp(pedido({ EventType: "messages_update", token: TOKEN, type: "ReadReceipt", state: "Read", event: { MessageIDs: ["A", "B"] } }), d);
    expect(await r.json()).toMatchObject({ recibo: "lida", atualizadas: 2 });
    expect(d.atualizarStatus).toHaveBeenCalledWith(["A", "B"], "lida");
    await tratarWebhookWhatsapp(pedido({ EventType: "connection", token: TOKEN, instance: { status: "connected" } }), d);
    expect(d.atualizarConexao).toHaveBeenCalledWith("conectado");
    const quebrado = deps({ registrar: vi.fn(async () => Promise.reject(new Error("banco fora"))) });
    expect((await tratarWebhookWhatsapp(pedido(mensagem({})), quebrado.d)).status).toBe(500);
  });
});

const CONFIG: ConfigDosLembretes = {
  confirmacao_ativa: true,
  lembrete_24h_ativo: true,
  lembrete_2h_ativo: false,
  texto_confirmacao: "Oi, {{nome}}! Seu horário em {{empresa}} é {{data}} às {{hora}}.",
  texto_24h: "Amanhã às {{hora}}.",
  texto_2h: "Hoje às {{hora}}.",
};

describe("lembretes", () => {
  it("troca as variáveis no fuso; sem nome, tira o {{nome}} sem deixar vírgula sobrando", () => {
    const inicio = new Date("2026-12-11T17:30:00Z"); // 14:30 em São Paulo
    expect(montarTextoDoLembrete(CONFIG.texto_confirmacao, { nome: "Maria Clara", inicio, empresa: "Clínica Sol", fuso: "America/Sao_Paulo" })).toBe("Oi, Maria! Seu horário em Clínica Sol é 11/12 às 14:30.");
    expect(montarTextoDoLembrete(CONFIG.texto_confirmacao, { nome: "+5531977776666", inicio, empresa: "Clínica Sol" })).toBe("Oi! Seu horário em Clínica Sol é 11/12 às 14:30.");
  });

  it("quando não manda (ou espera)", () => {
    const agora = new Date("2026-12-10T12:00:00Z");
    const base = { id: "l", tipo: "24h" as const, enviar_em: "2026-12-10T11:59:00Z", tentativas: 1, inicio_em: "2026-12-11T12:00:00Z", status_do_compromisso: "agendado", lead_id: "x", lead_nome: "A", telefone_chave: "5531977776666", whatsapp_optout: false, empresa_nome: "E" };
    expect(motivoParaNaoMandar(base, CONFIG, true, agora)).toBeNull();
    expect(motivoParaNaoMandar({ ...base, tipo: "2h" }, CONFIG, true, agora)?.motivo).toMatch(/desligado/);
    expect(motivoParaNaoMandar({ ...base, status_do_compromisso: "cancelado" }, CONFIG, true, agora)?.motivo).toMatch(/encerrado/);
    expect(motivoParaNaoMandar({ ...base, whatsapp_optout: true }, CONFIG, true, agora)?.motivo).toMatch(/pediu/);
    expect(motivoParaNaoMandar({ ...base, telefone_chave: null }, CONFIG, true, agora)?.motivo).toMatch(/telefone/);
    expect(motivoParaNaoMandar({ ...base, inicio_em: "2026-12-10T11:00:00Z" }, CONFIG, true, agora)?.motivo).toMatch(/passou/);
    expect(motivoParaNaoMandar({ ...base, tipo: "confirmacao", enviar_em: "2026-12-10T10:00:00Z" }, CONFIG, true, agora)?.motivo).toMatch(/atrasada/);
    expect(motivoParaNaoMandar(base, CONFIG, false, agora)).toEqual({ motivo: "WhatsApp desconectado", esperar: true });
  });
});

describe("a conversa para a IA", () => {
  it("junta os do mesmo lado, começa pelo lead, pula envio com erro e descreve mídia", () => {
    const h = montarHistorico([
      { direcao: "saida", tipo: "texto", texto: "Lembrete: amanhã às 9h", midia_nome: null, status: "enviada" },
      { direcao: "entrada", tipo: "texto", texto: "Oi", midia_nome: null, status: "recebida" },
      { direcao: "entrada", tipo: "audio", texto: null, midia_nome: null, status: "recebida" },
      { direcao: "saida", tipo: "texto", texto: "não saiu", midia_nome: null, status: "erro" },
      { direcao: "saida", tipo: "texto", texto: "Olá! Como posso ajudar?", midia_nome: null, status: "enviada" },
      { direcao: "entrada", tipo: "documento", texto: null, midia_nome: "exame.pdf", status: "recebida" },
    ]);
    expect(h.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(h[0]!.content).toMatch(/^Oi\n\[A pessoa mandou um áudio/);
    expect(h[2]!.content).toBe("[Documento: exame.pdf]");
    expect(textoParaAIa({ direcao: "saida", tipo: "audio", texto: null, midia_nome: null, status: "enviada" })).toBe("[Áudio enviado pela equipe]");
  });

  it("balões: até 3, separados por linha em branco", () => {
    expect(emBaloes("Oi, Maria!\n\nTemos quarta às 14h.\n\n\nOu quinta às 9h.\n\nQual prefere?")).toEqual(["Oi, Maria!", "Temos quarta às 14h.", "Ou quinta às 9h."]);
  });

  it("custo pela tabela do Studio e o que impede a IA", () => {
    expect(custoEmDolar({ entrada: 1_000_000, saida: 100_000, cacheEscrita: 0, cacheLeitura: 2_000_000 }, "claude-sonnet-5-5")).toBeCloseTo(2 + 1 + 0.2, 5);
    const config = { empresa_id: "e", ativa: true, nome: "Ana", modelo: "claude-sonnet-5-5", dados_da_empresa: null, horario: null, teto_dia_usd: 5, teto_turno_usd: 0.5, circuito_aberto_ate: null, falhas_seguidas: 0 };
    const agora = new Date();
    expect(motivoParaNaoResponder(config, true, agora)).toBeNull();
    expect(motivoParaNaoResponder({ ...config, ativa: false }, true, agora)).toBe("IA desligada");
    expect(motivoParaNaoResponder(config, false, agora)).toBe("sem a chave da Anthropic");
    expect(motivoParaNaoResponder({ ...config, circuito_aberto_ate: new Date(agora.getTime() + 60_000).toISOString() }, true, agora)).toMatch(/circuito/);
  });
});
