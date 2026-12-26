import { idDaMensagem, telefoneDoJid } from "./telefone";

// O que chega no webhook da UAZAPI (docs.uazapi.com › webhooks, conferido em 09/12/2026). Todo corpo
// traz `token` (o da instância) e `instanceName`: o receptor confere o token (a doc manda validar o
// token, não o owner). Três eventos interessam:
//   messages         { message: { messageid, chatid, sender, senderName, fromMe, isGroup, messageType,
//                      text, content, messageTimestamp (ms), wasSentByApi }, chat }
//   messages_update  { type: ReadReceipt | GroupReceipts | DeletedMessage, state: Read | Deleted,
//                      event: { MessageIDs: [...], Type } }
//   connection       { instance: { status, name, lastDisconnectReason } }

export type TipoDaMensagem = "texto" | "audio" | "imagem" | "video" | "documento" | "figurinha" | "outro";

export type EventoDoWhatsapp =
  | {
      tipo: "mensagem";
      direcao: "entrada" | "saida";
      telefone: string;
      nome: string | null;
      idExterno: string | null;
      tipoDaMensagem: TipoDaMensagem;
      texto: string | null;
      temMidia: boolean;
      nomeDoArquivo: string | null;
      enviadaEm: string | null;
      /** Mandada pela API (o próprio sistema): já está gravada; o eco só confirma. */
      pelaApi: boolean;
    }
  | { tipo: "recibo"; ids: string[]; status: "entregue" | "lida" }
  | { tipo: "conexao"; estado: "conectado" | "desconectado" | "conectando" | "hibernado" }
  | { tipo: "ignorado"; motivo: string };

/** Textos que a UAZAPI manda quando a mensagem não pôde ser decifrada (chega de novo depois). */
const NAO_DECIFRADA = new Set(["undecryptable", "waiting for this message", "waiting for this message. this may take a while.", "this message couldn't be decrypted", "esta mensagem não pôde ser descriptografada"]);

function tipoDaMensagem(messageType: string): TipoDaMensagem {
  const t = messageType.toLowerCase();
  if (t.includes("audio") || t === "ptt") return "audio";
  if (t.includes("image")) return "imagem";
  if (t.includes("video")) return "video";
  if (t.includes("document")) return "documento";
  if (t.includes("sticker")) return "figurinha";
  if (t === "conversation" || t.includes("extendedtext") || t === "text" || t === "") return "texto";
  return "outro";
}

function textoDe(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim().slice(0, 8000) : null;
}

export function lerEvento(corpo: unknown): EventoDoWhatsapp {
  const c = (corpo ?? {}) as Record<string, unknown>;
  const tipoDoEvento = typeof c.EventType === "string" ? c.EventType : "";

  if (tipoDoEvento === "connection") {
    const status = (c.instance as { status?: unknown } | undefined)?.status;
    const mapa = { connected: "conectado", disconnected: "desconectado", connecting: "conectando", hibernated: "hibernado" } as const;
    const estado = typeof status === "string" ? mapa[status as keyof typeof mapa] : undefined;
    return estado ? { tipo: "conexao", estado } : { tipo: "ignorado", motivo: "conexão sem estado" };
  }

  if (tipoDoEvento === "messages_update") {
    const tipo = typeof c.type === "string" ? c.type : "";
    const evento = (c.event ?? {}) as { MessageIDs?: unknown; Type?: unknown };
    const ids = Array.isArray(evento.MessageIDs) ? evento.MessageIDs.map(idDaMensagem).filter((x): x is string => !!x).slice(0, 200) : [];
    if (!ids.length) return { tipo: "ignorado", motivo: "recibo sem ids" };
    const estado = String(c.state ?? evento.Type ?? "").toLowerCase();
    if (tipo === "ReadReceipt" && (estado === "read" || estado === "played")) return { tipo: "recibo", ids, status: "lida" };
    if (tipo === "ReadReceipt" && estado === "delivered") return { tipo: "recibo", ids, status: "entregue" };
    return { tipo: "ignorado", motivo: `messages_update ${tipo || "?"}` };
  }

  if (tipoDoEvento !== "messages") return { tipo: "ignorado", motivo: `evento ${tipoDoEvento || "?"}` };

  const m = (c.message ?? {}) as Record<string, unknown>;
  const chat = (c.chat ?? {}) as Record<string, unknown>;
  if (m.isGroup === true) return { tipo: "ignorado", motivo: "grupo" };
  const telefone = telefoneDoJid(m.chatid) ?? telefoneDoJid(chat.wa_chatid) ?? (m.fromMe === true ? null : telefoneDoJid(m.sender_pn) ?? telefoneDoJid(m.sender));
  if (!telefone) return { tipo: "ignorado", motivo: "sem telefone (grupo, canal ou id escondido)" };
  const messageType = typeof m.messageType === "string" ? m.messageType : "";
  const tipo = tipoDaMensagem(messageType);
  if (/reaction|protocol|e2e_notification|ciphertext|messagestub|groupinvite/i.test(messageType)) return { tipo: "ignorado", motivo: `tipo ${messageType}` };
  const conteudo = (m.content && typeof m.content === "object" ? m.content : {}) as Record<string, unknown>;
  let texto = textoDe(m.text) ?? (typeof m.content === "string" ? textoDe(m.content) : null) ?? textoDe(conteudo.caption) ?? textoDe(conteudo.text);
  if (texto && NAO_DECIFRADA.has(texto.toLowerCase())) return { tipo: "ignorado", motivo: "mensagem não decifrada (chega de novo)" };
  const temMidia = tipo === "audio" || tipo === "imagem" || tipo === "video" || tipo === "documento" || tipo === "figurinha";
  if (tipo === "documento" && !texto) texto = textoDe(conteudo.caption);
  if (!texto && !temMidia) return { tipo: "ignorado", motivo: "sem conteúdo" };
  const ts = typeof m.messageTimestamp === "number" ? m.messageTimestamp : Number(m.messageTimestamp);
  const enviadaEm = Number.isFinite(ts) && ts > 0 ? new Date(ts < 1e12 ? ts * 1000 : ts).toISOString() : null;
  const nome = textoDe(m.senderName) ?? textoDe(chat.wa_contactName) ?? textoDe(chat.name);
  return {
    tipo: "mensagem",
    direcao: m.fromMe === true ? "saida" : "entrada",
    telefone,
    nome: m.fromMe === true ? null : nome ? nome.slice(0, 120) : null,
    idExterno: idDaMensagem(m.messageid ?? m.id),
    tipoDaMensagem: tipo === "outro" && texto ? "texto" : tipo,
    texto,
    temMidia,
    nomeDoArquivo: tipo === "documento" ? textoDe(conteudo.fileName)?.slice(0, 200) ?? null : null,
    enviadaEm,
    pelaApi: m.wasSentByApi === true,
  };
}

/** O token da instância que veio no corpo (para conferir com UAZAPI_INSTANCIA_TOKEN). */
export function tokenDoCorpo(corpo: unknown): string | null {
  const t = (corpo as { token?: unknown } | null)?.token;
  return typeof t === "string" && t.trim() ? t.trim() : null;
}
