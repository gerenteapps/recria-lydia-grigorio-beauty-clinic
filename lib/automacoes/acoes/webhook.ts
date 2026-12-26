// Ação "Mandar para outro sistema" (webhook).
// Só https, fora da rede interna (webhook/url-segura.ts: formato no preparar, DNS no
// aplicar e de novo na conexão, pelo fetch do motor), 10 s de prazo, redirecionamento não
// seguido (3xx é falha), corpo ≤ 32 KB
// assinado com HMAC (X-Recria-Assinatura: t=…,v1=…) quando AUTOMACOES_WEBHOOK_SEGREDO
// existe. O corpo leva só os dados que o autor marcou:
//   { evento, automacao: {id, nome}, lead: {id, ...campos}, gatilho, enviado_em }
// Tenta de novo (1, 5 e 15 min) só se o autor marcou e só em erro temporário.

import { hostDaUrl } from "../definicao";
import { ErroDeAcao } from "../erros";
import type { PassoDoTipo } from "../tipos";
import { assinarCorpo } from "../webhook/assinar";
import { analisarUrl, CODIGO_IP_BLOQUEADO, urlPermitida } from "../webhook/url-segura";
import { cortar, nomeDoLead, type Acao, type ContextoDaAcao } from "./comum";

export const LIMITE_DO_CORPO = 32 * 1024;
export const PRAZO_MS = 10_000;
export const USER_AGENT = "Recr.ia-Automacoes/1.0";

/** Chaves das variáveis que podem ir no corpo (as do catálogo) e o mapa que vira `lead`. */
export const CAMPOS_DO_WEBHOOK = ["lead.nome", "lead.telefone", "lead.email", "lead.origem", "lead.valor_estimado", "lead.link", "etapa.nome", "funil.nome", "responsavel.nome", "responsavel.email"] as const;

export interface CorpoDoWebhook {
  evento: string;
  automacao: { id: string; nome: string };
  lead: Record<string, string>;
  gatilho: Record<string, unknown> | null;
  enviado_em: string;
}

export function corpoDoWebhook({ automacao, lead, campos, vars, evento, agora }: { automacao: { id: string; nome: string; gatilhoTipo: string | null }; lead: { id: string }; campos: string[]; vars: Record<string, string>; evento: Record<string, unknown> | null; agora: Date }): CorpoDoWebhook {
  const dados: Record<string, string> = { id: lead.id };
  for (const chave of campos) {
    if (Object.prototype.hasOwnProperty.call(vars, chave)) dados[chave.replace(/^lead\./, "").replace(/\./g, "_")] = vars[chave] ?? "";
  }
  return {
    evento: automacao.gatilhoTipo ?? "automacao",
    automacao: { id: automacao.id, nome: automacao.nome },
    lead: dados,
    gatilho: evento,
    enviado_em: agora.toISOString(),
  };
}

export interface PlanoDoWebhook {
  url: string;
  host: string;
  corpo: CorpoDoWebhook;
}

function classificarStatus(status: number): "ok" | "retry" | "failed" {
  if (status >= 200 && status < 300) return "ok";
  if (status === 408 || status === 425 || status === 429 || status >= 500) return "retry";
  return "failed";
}

/** Sinal que aborta o envio depois de `ms`. */
function prazo(ms: number): AbortSignal {
  if (typeof AbortSignal.timeout === "function") return AbortSignal.timeout(ms);
  const c = new AbortController();
  setTimeout(() => c.abort(), ms);
  return c.signal;
}

const webhook: Acao<PlanoDoWebhook> = {
  tipo: "webhook",
  externa: true,
  // Do nosso lado não é: o outro sistema deduplica pelo X-Recria-Entrega.
  idempotente: false,
  esperas: [60_000, 300_000, 900_000],
  maxTentativas: (passo) => ((passo as PassoDoTipo<"webhook">).tentar_de_novo ? 4 : 1),

  async preparar(ctx) {
    const passo = ctx.passo as PassoDoTipo<"webhook">;
    const validada = analisarUrl(passo.url);
    if (!validada.ok) throw new ErroDeAcao("WEBHOOK_URL_RECUSADA", { detalhe: `endereço recusado: ${validada.motivo}` });
    const host = hostDaUrl(validada.url.href) ?? validada.url.hostname;
    const corpo = corpoDoWebhook({
      automacao: ctx.automacao,
      lead: ctx.lead,
      campos: passo.campos,
      vars: ctx.vars,
      evento: ctx.evento ? { tipo: ctx.evento.tipo, ocorrido_em: ctx.evento.ocorrido_em, dados: ctx.evento.dados } : null,
      agora: ctx.agora(),
    });
    const texto = JSON.stringify(corpo);
    if (Buffer.byteLength(texto, "utf8") > LIMITE_DO_CORPO) throw new ErroDeAcao("ERRO_INTERNO", { detalhe: `o corpo passou de ${LIMITE_DO_CORPO} bytes` });
    const alertas: string[] = [];
    if (!ctx.segredoDoWebhook) alertas.push("Sem AUTOMACOES_WEBHOOK_SEGREDO no servidor: o envio sai sem assinatura HMAC.");
    const n = passo.campos.length;
    return {
      plano: { url: validada.url.href, host, corpo },
      previa: cortar(texto, 1000),
      texto: `Mandaria ${n === 1 ? "1 dado" : `${n} dados`} de ${nomeDoLead(ctx.lead)} para ${host}`,
      alertas,
    };
  },

  async aplicar(plano, ctx) {
    return enviar(plano, ctx);
  },
};

export async function enviar(plano: PlanoDoWebhook, ctx: ContextoDaAcao): Promise<{ resultado: Record<string, unknown> }> {
  const passo = ctx.passo as PassoDoTipo<"webhook">;
  const tentarDeNovo = passo.tentar_de_novo === true;
  const destino = await urlPermitida(plano.url);
  if (!destino.ok) {
    const dns = /DNS/.test(destino.motivo);
    throw new ErroDeAcao(dns ? "WEBHOOK_ERRO_HTTP" : "WEBHOOK_URL_RECUSADA", { transitorio: dns && tentarDeNovo, detalhe: destino.motivo });
  }
  const corpo = JSON.stringify(plano.corpo);
  const entrega = `${ctx.execucao?.id ?? "teste"}:${ctx.indice}`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": USER_AGENT,
    "X-Recria-Evento": plano.corpo.evento,
    "X-Recria-Entrega": entrega,
    "X-Recria-Tentativa": String(ctx.tentativa ?? 1),
  };
  if (ctx.segredoDoWebhook) headers["X-Recria-Assinatura"] = assinarCorpo(ctx.segredoDoWebhook, corpo, Math.floor(ctx.agora().getTime() / 1000));

  let status: number;
  try {
    const res = await ctx.fetch(destino.url, { method: "POST", headers, body: corpo, redirect: "manual", signal: prazo(PRAZO_MS), cache: "no-store" });
    status = res.status;
    // O corpo da resposta nunca é guardado: descarta e libera o socket.
    await Promise.resolve(res.body?.cancel?.()).catch(() => undefined);
  } catch (e) {
    // Na hora de conectar, o nome resolveu para um IP bloqueado (o DNS mudou depois do urlPermitida)
    if ((e as { code?: unknown } | null)?.code === CODIGO_IP_BLOQUEADO) throw new ErroDeAcao("WEBHOOK_URL_RECUSADA", { detalhe: "o host resolve para um IP privado" });
    const nome = e instanceof Error ? e.name : "";
    const tempo = nome === "TimeoutError" || nome === "AbortError";
    throw new ErroDeAcao(tempo ? "WEBHOOK_TEMPO_ESGOTADO" : "WEBHOOK_ERRO_HTTP", { transitorio: tentarDeNovo, detalhe: tempo ? "sem resposta em 10 s" : "erro de rede" });
  }
  const classe = classificarStatus(status);
  if (classe === "retry") throw new ErroDeAcao("WEBHOOK_ERRO_HTTP", { transitorio: tentarDeNovo, detalhe: `HTTP ${status}` });
  // 3xx é falha: o redirecionamento não é seguido (SSRF).
  if (classe === "failed") throw new ErroDeAcao("WEBHOOK_ERRO_HTTP", { detalhe: `HTTP ${status}` });
  return { resultado: { http_status: status, host: plano.host, entrega, previa: `dados enviados para ${plano.host}` } };
}

export default webhook;
