import { idDaMensagem } from "./telefone";

// Cliente da instância na UAZAPI (uazapiGO v2, header `token`), conferido na documentação oficial
// (docs.uazapi.com, 09/12/2026) e no uso de produção do Venttur (academy-system/server/routes/
// uazapi-proxy.js). Prazo de 15 s; envio NUNCA tenta de novo (uma 1ª tentativa que entregou e perdeu
// a resposta viraria mensagem dobrada).

export type EstadoDoNumero = "desconectado" | "conectando" | "conectado" | "hibernado";

export interface SituacaoDoNumero {
  estado: EstadoDoNumero;
  /** O QR em data URL ("data:image/png;base64,…") enquanto conecta. */
  qrcode: string | null;
  /** O número conectado (dígitos), quando a API diz. */
  numero: string | null;
}

/** ptt = áudio de voz (gravado no card), que o WhatsApp mostra como mensagem de voz. */
export type TipoDeMidia = "image" | "video" | "document" | "audio" | "ptt";

/** O nome e a foto do contato no WhatsApp (POST /chat/details). */
export interface DetalhesDoContato {
  foto: string | null;
  nome: string | null;
}

export interface ClienteUazapi {
  conectar(): Promise<SituacaoDoNumero>;
  situacao(): Promise<SituacaoDoNumero>;
  desconectar(): Promise<void>;
  enviarTexto(numero: string, texto: string, opcoes?: { atrasoMs?: number }): Promise<{ id: string | null }>;
  enviarMidia(numero: string, midia: { tipo: TipoDeMidia; url: string; legenda?: string; nome?: string; mime?: string }): Promise<{ id: string | null }>;
  /** O arquivo de uma mensagem recebida: link público que vale 2 dias (guardar no Storage). */
  baixarMidia(idExterno: string): Promise<{ url: string; mime: string | null }>;
  /** Garante o webhook do sistema na instância sem tocar nos outros (o registrarWebhookUazapi do Venttur). */
  garantirWebhook(url: string): Promise<ResultadoDoWebhook>;
  /** Nome e foto do contato (como o Venttur: imagePreview || image; o nome salvo no celular ou o do perfil). */
  detalhesDoContato(numero: string): Promise<DetalhesDoContato>;
}

/** Lê o /chat/details: a foto só em https; o nome salvo no celular, o do perfil ou o "name". */
export function lerDetalhesDoContato(corpo: unknown): DetalhesDoContato {
  const c = (corpo ?? {}) as Record<string, unknown>;
  const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const foto = [c.imagePreview, c.image].map(texto).find((v): v is string => !!v && v.startsWith("https://") && v.length <= 2000) ?? null;
  const nome = [c.wa_contactName, c.wa_name, c.name].map(texto).find((v): v is string => !!v && !/^\+?\d[\d\s()-]*$/.test(v)) ?? null;
  return { foto, nome: nome ? nome.slice(0, 120) : null };
}

export type AcaoDoWebhook = "manter" | "update" | "add" | "simples";
export interface ResultadoDoWebhook {
  ok: boolean;
  acao: AcaoDoWebhook | "listar";
  status: number | null;
}

/** O que o webhook do sistema (/api/webhooks/whatsapp, 0010) processa: os mesmos da publicação. */
export const EVENTOS_DO_WEBHOOK = ["messages", "messages_update", "connection"] as const;
export const MENSAGENS_FORA_DO_WEBHOOK = ["wasSentByApi", "isGroupYes"] as const;

interface EntradaDeWebhook {
  id?: unknown;
  url?: unknown;
  enabled?: unknown;
  events?: unknown;
}

/** A lista de webhooks da instância (a UAZAPI v2 devolve um array; a antiga, um objeto só: null). */
export function normalizarListaDeWebhooks(corpo: unknown): EntradaDeWebhook[] | null {
  const c = corpo as { webhooks?: unknown; data?: unknown } | null;
  const lista = Array.isArray(corpo) ? corpo : Array.isArray(c?.webhooks) ? c.webhooks : Array.isArray(c?.data) ? c.data : null;
  return lista ? (lista.filter((e) => e && typeof e === "object") as EntradaDeWebhook[]) : null;
}

/**
 * O que fazer com a lista (pura, como o planejarWebhook do Venttur). As nossas são as entradas cujo
 * endereço é o deste sistema (/api/webhooks/whatsapp no mesmo host); as outras nunca são tocadas.
 *   manter: a nossa já está igual e ligada · update: a nossa mudou · add: não há a nossa
 *   remover: cópias da nossa (gravariam cada mensagem duas vezes)
 */
export function planejarWebhook(lista: readonly EntradaDeWebhook[], url: string): { acao: "manter" | "update" | "add"; id?: string; remover: string[] } {
  const alvoUrl = (() => {
    try {
      const u = new URL(url);
      return `${u.host}${u.pathname}`;
    } catch {
      return url;
    }
  })();
  const nossas = lista.filter((e) => {
    if (typeof e.url !== "string") return false;
    try {
      const u = new URL(e.url);
      return `${u.host}${u.pathname}` === alvoUrl;
    } catch {
      return false;
    }
  });
  const id = (e: EntradaDeWebhook) => (typeof e.id === "string" || typeof e.id === "number" ? String(e.id) : null);
  if (nossas.length === 0) return { acao: "add", remover: [] };
  const temEventos = (e: EntradaDeWebhook) => EVENTOS_DO_WEBHOOK.every((x) => Array.isArray(e.events) && e.events.includes(x));
  const igual = (e: EntradaDeWebhook) => e.url === url && e.enabled !== false && temEventos(e);
  const alvo = nossas.find((e) => id(e) && igual(e)) ?? nossas.find((e) => id(e)) ?? null;
  if (!alvo) return { acao: "add", remover: [] };
  const remover = nossas.filter((e) => e !== alvo && id(e)).map((e) => id(e)!);
  return { acao: igual(alvo) ? "manter" : "update", id: id(alvo)!, remover };
}

export class ErroDaUazapi extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = "ErroDaUazapi";
  }
}

const ESTADOS: Record<string, EstadoDoNumero> = { connected: "conectado", connecting: "conectando", disconnected: "desconectado", hibernated: "hibernado" };

/**
 * Lê a instância como a API devolve em /instance/connect e /instance/status. Como o Venttur em
 * produção: conectado se qualquer um dos sinais diz (instance.status, status.connected, connected);
 * o número vem de status.jid.user ou, sem ele, de instance.owner; o QR pode vir em base64 puro.
 */
export function lerSituacao(corpo: unknown): SituacaoDoNumero {
  const c = (corpo ?? {}) as { instance?: { status?: unknown; qrcode?: unknown; owner?: unknown }; status?: { connected?: unknown; loggedIn?: unknown; jid?: { user?: unknown } | string | null }; connected?: unknown };
  const bruto = typeof c.instance?.status === "string" ? c.instance.status : "";
  let estado: EstadoDoNumero = ESTADOS[bruto] ?? "desconectado";
  if (c.status?.connected === true || c.connected === true) estado = "conectado";
  const qrBruto = typeof c.instance?.qrcode === "string" ? c.instance.qrcode.trim() : "";
  const qr = qrBruto.startsWith("data:image/") ? qrBruto : /^[A-Za-z0-9+/]{100,}={0,2}$/.test(qrBruto) ? `data:image/png;base64,${qrBruto}` : null;
  const jid = c.status?.jid;
  const doJid = typeof jid === "object" && jid ? jid.user : typeof jid === "string" ? jid.split(/[@:]/)[0] : null;
  const candidatos = [doJid, typeof c.instance?.owner === "string" ? c.instance.owner.split(/[@:]/)[0] : null];
  const numero = candidatos.find((v): v is string => typeof v === "string" && /^\d{10,15}$/.test(v)) ?? null;
  return { estado, qrcode: estado === "conectado" ? null : qr, numero };
}

export function criarClienteUazapi(config: { base: string; token: string }, opcoes: { fetch?: typeof fetch; prazoMs?: number } = {}): ClienteUazapi {
  const buscar = opcoes.fetch ?? fetch;
  const prazo = opcoes.prazoMs ?? 15_000;

  async function chamar(metodo: "GET" | "POST", caminho: string, corpo?: unknown, prazoExtra = 0): Promise<unknown> {
    return (await chamarComStatus(metodo, caminho, corpo, prazoExtra, true)).json;
  }

  async function chamarComStatus(metodo: "GET" | "POST", caminho: string, corpo: unknown, prazoExtra: number, lancar: boolean): Promise<{ status: number; ok: boolean; json: unknown }> {
    let resposta: Response;
    try {
      resposta = await buscar(`${config.base}${caminho}`, {
        method: metodo,
        headers: { "Content-Type": "application/json", Accept: "application/json", token: config.token },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
        signal: AbortSignal.timeout(prazo + prazoExtra),
        cache: "no-store",
      });
    } catch (e) {
      const tempo = e instanceof Error && /timeout|abort/i.test(`${e.name} ${e.message}`);
      throw new ErroDaUazapi(tempo ? "A UAZAPI demorou demais para responder." : "Não deu para falar com a UAZAPI.", null);
    }
    const texto = await resposta.text();
    let json: unknown = null;
    try {
      json = texto ? JSON.parse(texto) : null;
    } catch {
      json = null;
    }
    if (!resposta.ok && lancar) {
      const erro = (json as { error?: unknown; message?: unknown } | null)?.error ?? (json as { message?: unknown } | null)?.message;
      throw new ErroDaUazapi(`UAZAPI ${resposta.status}${typeof erro === "string" ? `: ${erro.slice(0, 160)}` : ""}`, resposta.status);
    }
    return { status: resposta.status, ok: resposta.ok, json };
  }

  const idDoEnvio = (corpo: unknown): string | null => {
    const c = (corpo ?? {}) as { messageid?: unknown; id?: unknown; key?: { id?: unknown }; messageId?: unknown };
    return idDaMensagem(c.messageid ?? c.id ?? c.key?.id ?? c.messageId ?? null);
  };

  return {
    async conectar() {
      return lerSituacao(await chamar("POST", "/instance/connect", {}));
    },
    async situacao() {
      return lerSituacao(await chamar("GET", "/instance/status"));
    },
    async desconectar() {
      await chamar("POST", "/instance/disconnect", {});
    },
    async enviarTexto(numero, texto, o = {}) {
      const atraso = Math.max(0, Math.min(o.atrasoMs ?? 0, 10_000));
      const corpo = await chamar("POST", "/send/text", { number: numero, text: texto, ...(atraso ? { delay: atraso } : {}) }, atraso);
      return { id: idDoEnvio(corpo) };
    },
    async enviarMidia(numero, m) {
      const corpo = await chamar(
        "POST",
        "/send/media",
        { number: numero, type: m.tipo, file: m.url, text: m.legenda ?? "", ...(m.tipo === "document" && m.nome ? { docName: m.nome } : {}), ...(m.mime ? { mimetype: m.mime } : {}) },
        15_000,
      );
      return { id: idDoEnvio(corpo) };
    },
    async baixarMidia(idExterno) {
      const corpo = (await chamar("POST", "/message/download", { id: idExterno, return_link: true, generate_mp3: false }, 15_000)) as { fileURL?: unknown; mimetype?: unknown } | null;
      const url = typeof corpo?.fileURL === "string" ? corpo.fileURL : null;
      if (!url) throw new ErroDaUazapi("A UAZAPI não devolveu o arquivo.", 200);
      return { url, mime: typeof corpo?.mimetype === "string" ? corpo.mimetype : null };
    },
    async detalhesDoContato(numero) {
      return lerDetalhesDoContato(await chamar("POST", "/chat/details", { number: numero, preview: true }));
    },
    async garantirWebhook(url) {
      const config = { enabled: true, events: [...EVENTOS_DO_WEBHOOK], excludeMessages: [...MENSAGENS_FORA_DO_WEBHOOK] };
      const lista = await chamarComStatus("GET", "/webhook", undefined, 0, false);
      // 404 = a instância não tem webhook nenhum: segue para o add; outro erro não mexe em nada
      if (!lista.ok && lista.status !== 404) return { ok: false, acao: "listar", status: lista.status };
      const entradas = lista.ok ? normalizarListaDeWebhooks(lista.json) : [];
      if (!entradas) {
        // UAZAPI antiga (um webhook só): o modo simples é o único que ela entende
        const r = await chamarComStatus("POST", "/webhook", { url, ...config }, 0, false);
        return { ok: r.ok, acao: "simples", status: r.status };
      }
      const plano = planejarWebhook(entradas, url);
      let resultado: ResultadoDoWebhook;
      if (plano.acao === "manter") resultado = { ok: true, acao: "manter", status: 200 };
      else if (plano.acao === "update") {
        const r = await chamarComStatus("POST", "/webhook", { action: "update", id: plano.id, url, ...config }, 0, false);
        if (r.ok) resultado = { ok: true, acao: "update", status: r.status };
        else {
          // update recusado: põe o nosso e só então tira a entrada antiga (nunca fica sem webhook)
          const add = await chamarComStatus("POST", "/webhook", { action: "add", url, ...config }, 0, false);
          resultado = { ok: add.ok, acao: "add", status: add.status };
          if (add.ok && plano.id) plano.remover.push(plano.id);
        }
      } else {
        const r = await chamarComStatus("POST", "/webhook", { action: "add", url, ...config }, 0, false);
        resultado = { ok: r.ok, acao: "add", status: r.status };
      }
      if (resultado.ok) for (const id of plano.remover) await chamarComStatus("POST", "/webhook", { action: "delete", id }, 0, false).catch(() => null);
      return resultado;
    },
  };
}
