import { describe, expect, it, vi } from "vitest";
import { baseValida, configDoWhatsapp, oQueFaltaNoWhatsapp } from "./config";
import { lerEvento, tokenDoCorpo } from "./eventos";
import { formatarTelefone, idDaMensagem, telefoneDoJid } from "./telefone";
import { fotoVelha, nomeEhTelefone } from "./contato";
import { motivoParaPularOLead } from "./ia/turno";
import { criarClienteUazapi, ErroDaUazapi, lerDetalhesDoContato, lerSituacao, planejarWebhook } from "./uazapi";

describe("config do WhatsApp", () => {
  it("só aceita servidor https da UAZAPI (uazapi.com ou orkesio.dev); o localhost só no e2e", () => {
    expect(baseValida("https://ventture.uazapi.com/")).toBe("https://ventture.uazapi.com");
    expect(baseValida("https://ventture-crm.orkesio.dev/")).toBe("https://ventture-crm.orkesio.dev");
    expect(baseValida("https://orkesio.dev.evil.com")).toBeNull();
    expect(baseValida("https://ventture.orkesio.dev.evil.com")).toBeNull();
    expect(baseValida("http://ventture.orkesio.dev")).toBeNull();
    expect(baseValida("https://a.b.uazapi.com")).toBe("https://a.b.uazapi.com");
    expect(baseValida("http://ventture.uazapi.com")).toBeNull();
    expect(baseValida("https://uazapi.com.evil.com")).toBeNull();
    expect(baseValida("https://ventture.uazapi.com:8443")).toBeNull();
    expect(baseValida("https://user:x@ventture.uazapi.com")).toBeNull();
    expect(baseValida("http://localhost:3999")).toBeNull();
    expect(baseValida("http://localhost:3999", { WHATSAPP_PERMITIR_LOCAL: "1", NODE_ENV: "production" })).toBe("http://localhost:3999");
    expect(baseValida("http://localhost:3999", { WHATSAPP_PERMITIR_LOCAL: "1", VERCEL_ENV: "production" })).toBeNull();
  });

  it("precisa das duas variáveis; diz o que falta", () => {
    expect(configDoWhatsapp({ UAZAPI_URL: "https://x.uazapi.com", UAZAPI_INSTANCIA_TOKEN: "tok" })).toEqual({ base: "https://x.uazapi.com", token: "tok" });
    expect(configDoWhatsapp({ UAZAPI_URL: "https://x.uazapi.com" })).toBeNull();
    expect(configDoWhatsapp({ UAZAPI_URL: "https://x.uazapi.com", UAZAPI_INSTANCIA_TOKEN: "COLE-AQUI" })).toBeNull();
    expect(oQueFaltaNoWhatsapp({})).toEqual(["UAZAPI_URL", "UAZAPI_INSTANCIA_TOKEN"]);
    expect(oQueFaltaNoWhatsapp({ UAZAPI_URL: "http://x.com", UAZAPI_INSTANCIA_TOKEN: "t" })).toEqual(["UAZAPI_URL (precisa ser https://<servidor>.uazapi.com ou .orkesio.dev)"]);
  });
});

describe("telefone", () => {
  it("formata, tira o prefixo do id e lê o JID", () => {
    expect(formatarTelefone("5511999998888")).toBe("+55 11 99999-8888");
    expect(formatarTelefone("551133334444")).toBe("+55 11 3333-4444");
    expect(formatarTelefone("14155552671")).toBe("+14155552671");
    expect(idDaMensagem("5511999998888:3EB0ABC")).toBe("3EB0ABC");
    expect(idDaMensagem("3EB0ABC")).toBe("3EB0ABC");
    expect(idDaMensagem("")).toBeNull();
    expect(telefoneDoJid("5511999998888:12@s.whatsapp.net")).toBe("5511999998888");
    expect(telefoneDoJid("120363@g.us")).toBeNull();
    expect(telefoneDoJid("123@lid")).toBeNull();
  });
});

const base = { EventType: "messages", token: "tok-da-instancia", instanceName: "recria-x", owner: "5511900000000" };

describe("lerEvento", () => {
  it("mensagem de texto de entrada", () => {
    const e = lerEvento({
      ...base,
      message: { messageid: "5511900000000:ABC1", chatid: "5531977776666@s.whatsapp.net", fromMe: false, isGroup: false, messageType: "Conversation", text: " Oi! ", senderName: "Joana", messageTimestamp: 1765300000000 },
    });
    expect(e).toMatchObject({ tipo: "mensagem", direcao: "entrada", telefone: "5531977776666", nome: "Joana", idExterno: "ABC1", tipoDaMensagem: "texto", texto: "Oi!", temMidia: false, pelaApi: false });
    expect(e.tipo === "mensagem" && e.enviadaEm).toBe(new Date(1765300000000).toISOString());
    expect(tokenDoCorpo(base)).toBe("tok-da-instancia");
  });

  it("áudio sem texto tem mídia; documento leva o nome; segundos viram milissegundos", () => {
    const audio = lerEvento({ ...base, message: { messageid: "A2", chatid: "5531977776666@s.whatsapp.net", messageType: "AudioMessage", content: { seconds: 7 }, messageTimestamp: 1765300000 } });
    expect(audio).toMatchObject({ tipo: "mensagem", tipoDaMensagem: "audio", temMidia: true, texto: null });
    expect(audio.tipo === "mensagem" && audio.enviadaEm).toBe(new Date(1765300000 * 1000).toISOString());
    const doc = lerEvento({ ...base, message: { messageid: "A3", chatid: "5531977776666@s.whatsapp.net", messageType: "DocumentMessage", content: { fileName: "exame.pdf" } } });
    expect(doc).toMatchObject({ tipoDaMensagem: "documento", nomeDoArquivo: "exame.pdf", temMidia: true });
    const imagem = lerEvento({ ...base, message: { messageid: "A4", chatid: "5531977776666@s.whatsapp.net", messageType: "ImageMessage", content: { caption: "minha receita" } } });
    expect(imagem).toMatchObject({ tipoDaMensagem: "imagem", texto: "minha receita", temMidia: true });
  });

  it("saída do celular e eco do envio pela API", () => {
    const celular = lerEvento({ ...base, message: { messageid: "B1", chatid: "5531977776666@s.whatsapp.net", fromMe: true, messageType: "Conversation", text: "Oi, tudo bem?" } });
    expect(celular).toMatchObject({ tipo: "mensagem", direcao: "saida", nome: null, pelaApi: false });
    const eco = lerEvento({ ...base, message: { messageid: "B2", chatid: "5531977776666@s.whatsapp.net", fromMe: true, wasSentByApi: true, messageType: "Conversation", text: "x" } });
    expect(eco).toMatchObject({ direcao: "saida", pelaApi: true });
  });

  it("ignora grupo, reação, não decifrada, sem conteúdo e outros eventos", () => {
    expect(lerEvento({ ...base, message: { chatid: "120363@g.us", isGroup: true, text: "oi" } })).toMatchObject({ tipo: "ignorado" });
    expect(lerEvento({ ...base, message: { chatid: "5531977776666@s.whatsapp.net", messageType: "ReactionMessage", text: "👍" } })).toMatchObject({ tipo: "ignorado" });
    expect(lerEvento({ ...base, message: { chatid: "5531977776666@s.whatsapp.net", messageType: "Conversation", text: "undecryptable" } })).toMatchObject({ tipo: "ignorado" });
    expect(lerEvento({ ...base, message: { chatid: "5531977776666@s.whatsapp.net", messageType: "Conversation", text: "  " } })).toMatchObject({ tipo: "ignorado" });
    expect(lerEvento({ ...base, EventType: "presence" })).toMatchObject({ tipo: "ignorado" });
    expect(lerEvento(null)).toMatchObject({ tipo: "ignorado" });
  });

  it("recibo de leitura e estado da conexão", () => {
    expect(lerEvento({ ...base, EventType: "messages_update", type: "ReadReceipt", state: "Read", event: { MessageIDs: ["x:ID1", "ID2"], Type: "Read" } })).toEqual({ tipo: "recibo", ids: ["ID1", "ID2"], status: "lida" });
    expect(lerEvento({ ...base, EventType: "messages_update", type: "ReadReceipt", state: "Delivered", event: { MessageIDs: ["ID3"] } })).toEqual({ tipo: "recibo", ids: ["ID3"], status: "entregue" });
    expect(lerEvento({ ...base, EventType: "messages_update", type: "DeletedMessage", state: "Deleted", event: { MessageIDs: ["ID4"] } })).toMatchObject({ tipo: "ignorado" });
    expect(lerEvento({ ...base, EventType: "connection", instance: { status: "connected" } })).toEqual({ tipo: "conexao", estado: "conectado" });
    expect(lerEvento({ ...base, EventType: "connection", instance: { status: "disconnected" } })).toEqual({ tipo: "conexao", estado: "desconectado" });
  });
});

describe("cliente da UAZAPI", () => {
  const resposta = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });

  it("conectar lê o QR em instance.qrcode e o estado", async () => {
    const fetch = vi.fn(async () => resposta({ connected: false, instance: { status: "connecting", qrcode: "data:image/png;base64,AAA" } }));
    const c = criarClienteUazapi({ base: "https://x.uazapi.com", token: "tok" }, { fetch: fetch as unknown as typeof globalThis.fetch });
    expect(await c.conectar()).toEqual({ estado: "conectando", qrcode: "data:image/png;base64,AAA", numero: null });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://x.uazapi.com/instance/connect");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).token).toBe("tok");
  });

  it("situação conectada traz o número de status.jid.user e esconde o QR", () => {
    expect(lerSituacao({ instance: { status: "connected", qrcode: "data:image/png;base64,AAA" }, status: { connected: true, jid: { user: "5511900000000" } } })).toEqual({ estado: "conectado", qrcode: null, numero: "5511900000000" });
    expect(lerSituacao({})).toEqual({ estado: "desconectado", qrcode: null, numero: null });
  });

  it("como o Venttur: o número cai para instance.owner, qualquer sinal de conectado vale e o QR em base64 puro vira data URL", () => {
    expect(lerSituacao({ instance: { status: "connecting", owner: "5511988887777@s.whatsapp.net" }, status: { connected: true, jid: null } })).toEqual({ estado: "conectado", qrcode: null, numero: "5511988887777" });
    const base64 = "iVBORw0KGgo".padEnd(120, "A");
    expect(lerSituacao({ instance: { status: "connecting", qrcode: base64 } }).qrcode).toBe(`data:image/png;base64,${base64}`);
    expect(lerSituacao({ instance: { status: "connecting", qrcode: "não é imagem" } }).qrcode).toBeNull();
  });

  it("o plano do webhook só mexe na entrada deste sistema (mesmo host e caminho)", () => {
    const url = "https://clinica.vercel.app/api/webhooks/whatsapp";
    const n8n = { id: "n1", url: "https://n8n.exemplo.com/webhook/abc", enabled: true, events: ["messages"] };
    expect(planejarWebhook([n8n], url)).toEqual({ acao: "add", remover: [] });
    expect(planejarWebhook([n8n, { id: "w1", url, enabled: true, events: ["messages", "messages_update", "connection"] }], url)).toEqual({ acao: "manter", id: "w1", remover: [] });
    expect(planejarWebhook([{ id: "w1", url, enabled: false, events: ["messages"] }, { id: "w2", url, enabled: true, events: ["messages"] }, n8n], url)).toEqual({ acao: "update", id: "w1", remover: ["w2"] });
  });

  it("garantir o webhook: lista, acrescenta o nosso e não toca no do n8n; a UAZAPI antiga recebe o modo simples", async () => {
    const chamadas: { metodo: string; corpo: unknown }[] = [];
    const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
      chamadas.push({ metodo: init?.method ?? "GET", corpo: init?.body ? JSON.parse(init.body as string) : null });
      return init?.method === "GET" ? resposta([{ id: "n1", url: "https://n8n.exemplo.com/webhook/abc", enabled: true, events: ["messages"] }]) : resposta({ ok: true });
    });
    const c = criarClienteUazapi({ base: "https://x.uazapi.com", token: "tok" }, { fetch: fetch as unknown as typeof globalThis.fetch });
    expect(await c.garantirWebhook("https://clinica.vercel.app/api/webhooks/whatsapp")).toEqual({ ok: true, acao: "add", status: 200 });
    expect(chamadas).toHaveLength(2);
    expect(chamadas[1]).toEqual({ metodo: "POST", corpo: { action: "add", url: "https://clinica.vercel.app/api/webhooks/whatsapp", enabled: true, events: ["messages", "messages_update", "connection"], excludeMessages: ["wasSentByApi", "isGroupYes"] } });
    const antiga = vi.fn(async (_url: string, init?: RequestInit) => (init?.method === "GET" ? resposta({ url: "", enabled: false }) : resposta({ ok: true })));
    const c2 = criarClienteUazapi({ base: "https://x.uazapi.com", token: "tok" }, { fetch: antiga as unknown as typeof globalThis.fetch });
    expect(await c2.garantirWebhook("https://clinica.vercel.app/api/webhooks/whatsapp")).toMatchObject({ ok: true, acao: "simples" });
    const fora = vi.fn(async () => resposta({ error: "fora" }, 500));
    const c3 = criarClienteUazapi({ base: "https://x.uazapi.com", token: "tok" }, { fetch: fora as unknown as typeof globalThis.fetch });
    expect(await c3.garantirWebhook("https://clinica.vercel.app/api/webhooks/whatsapp")).toEqual({ ok: false, acao: "listar", status: 500 });
    expect(fora).toHaveBeenCalledTimes(1);
  });

  it("enviar texto devolve o id sem o prefixo e não tenta de novo em erro", async () => {
    const ok = vi.fn(async () => resposta({ messageid: "5511900000000:MSG1", response: { status: "success" } }));
    const c = criarClienteUazapi({ base: "https://x.uazapi.com", token: "tok" }, { fetch: ok as unknown as typeof globalThis.fetch });
    expect(await c.enviarTexto("5531977776666", "Oi", { atrasoMs: 2000 })).toEqual({ id: "MSG1" });
    expect(JSON.parse((ok.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)).toEqual({ number: "5531977776666", text: "Oi", delay: 2000 });
    const falha = vi.fn(async () => resposta({ error: "number not on whatsapp" }, 400));
    const c2 = criarClienteUazapi({ base: "https://x.uazapi.com", token: "tok" }, { fetch: falha as unknown as typeof globalThis.fetch });
    await expect(c2.enviarTexto("5531977776666", "Oi")).rejects.toMatchObject({ name: "ErroDaUazapi", status: 400, message: "UAZAPI 400: number not on whatsapp" });
    expect(falha).toHaveBeenCalledTimes(1);
  });

  it("mídia vai por URL com o nome do documento; baixar devolve o link", async () => {
    const fetch = vi.fn(async (url: string) => (String(url).endsWith("/message/download") ? resposta({ fileURL: "https://cdn.x/arq.ogg", mimetype: "audio/ogg" }) : resposta({ id: "M2" })));
    const c = criarClienteUazapi({ base: "https://x.uazapi.com", token: "tok" }, { fetch: fetch as unknown as typeof globalThis.fetch });
    expect(await c.enviarMidia("5531977776666", { tipo: "document", url: "https://s.supabase.co/assinado", nome: "orcamento.pdf", legenda: "Segue" })).toEqual({ id: "M2" });
    expect(JSON.parse((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)).toEqual({ number: "5531977776666", type: "document", file: "https://s.supabase.co/assinado", text: "Segue", docName: "orcamento.pdf" });
    expect(await c.baixarMidia("A2")).toEqual({ url: "https://cdn.x/arq.ogg", mime: "audio/ogg" });
  });

  it("rede fora vira ErroDaUazapi sem status", async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const c = criarClienteUazapi({ base: "https://x.uazapi.com", token: "tok" }, { fetch: fetch as unknown as typeof globalThis.fetch });
    await expect(c.situacao()).rejects.toBeInstanceOf(ErroDaUazapi);
  });
});

describe("o contato no card (0012)", () => {
  const resposta = (corpo: unknown) => new Response(JSON.stringify(corpo), { status: 200, headers: { "content-type": "application/json" } });

  it("o /chat/details: a foto só em https (prévia primeiro), o nome que não é telefone", async () => {
    expect(lerDetalhesDoContato({ imagePreview: "https://pps.whatsapp.net/p.jpg", image: "https://pps.whatsapp.net/g.jpg", wa_contactName: "", wa_name: "Maria Souza", name: "5534999990000" })).toEqual({ foto: "https://pps.whatsapp.net/p.jpg", nome: "Maria Souza" });
    expect(lerDetalhesDoContato({ imagePreview: "http://inseguro/p.jpg", wa_name: "+55 34 99999-0000" })).toEqual({ foto: null, nome: null });
    expect(lerDetalhesDoContato(null)).toEqual({ foto: null, nome: null });
    const fetch = vi.fn(async () => resposta({ image: "https://pps.whatsapp.net/g.jpg", wa_contactName: "Dona Ana" }));
    const c = criarClienteUazapi({ base: "https://x.uazapi.com", token: "tok" }, { fetch: fetch as unknown as typeof globalThis.fetch });
    expect(await c.detalhesDoContato("5534999990000")).toEqual({ foto: "https://pps.whatsapp.net/g.jpg", nome: "Dona Ana" });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://x.uazapi.com/chat/details");
    expect(JSON.parse(init.body as string)).toEqual({ number: "5534999990000", preview: true });
  });

  it("o lead que se chama só o telefone ganha o nome; a foto vale 7 dias", () => {
    expect(nomeEhTelefone("+55 34 99999-0000")).toBe(true);
    expect(nomeEhTelefone("99999-0000", "5534999990000")).toBe(true);
    expect(nomeEhTelefone("")).toBe(true);
    expect(nomeEhTelefone("Maria", "5534999990000")).toBe(false);
    const agora = new Date("2026-12-10T12:00:00Z");
    expect(fotoVelha(null, agora)).toBe(true);
    expect(fotoVelha("2026-12-05T12:00:00Z", agora)).toBe(false);
    expect(fotoVelha("2026-12-02T12:00:00Z", agora)).toBe(true);
  });

  it("a IA pula o contato desligado (antes da pausa e do resto)", () => {
    const agora = new Date("2026-12-10T12:00:00Z");
    const lead = { status: "ativo", ia_pausada_ate: null, ia_desligada: false, telefone_chave: "5534999990000" };
    expect(motivoParaPularOLead(lead, agora)).toBeNull();
    expect(motivoParaPularOLead({ ...lead, ia_desligada: true, ia_pausada_ate: "2026-12-10T13:00:00Z" }, agora)).toBe("desligada neste contato");
    expect(motivoParaPularOLead({ ...lead, ia_pausada_ate: "2026-12-10T13:00:00Z" }, agora)).toBe("pausada neste lead");
    expect(motivoParaPularOLead({ ...lead, ia_pausada_ate: "2026-12-10T11:00:00Z" }, agora)).toBeNull();
    expect(motivoParaPularOLead({ ...lead, status: "ganho" }, agora)).toBe("lead ganho");
    expect(motivoParaPularOLead({ ...lead, telefone_chave: null }, agora)).toBe("sem telefone");
    expect(motivoParaPularOLead(null, agora)).toBe("lead sumiu");
  });
});
