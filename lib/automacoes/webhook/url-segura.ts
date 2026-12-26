import { lookup as lookupDoSistema, type LookupAddress } from "node:dns";
import { lookup } from "node:dns/promises";
import { request as pedidoHttp } from "node:http";
import { request as pedidoHttps } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

// Guarda contra SSRF nos webhooks de saída das automações (docs/SEGURANCA.md, M1): só https,
// nunca endereço privado, reservado, loopback, link-local ou de metadados (169.254.169.254). O DNS
// é conferido antes de enviar (urlPermitida) e de novo na hora de conectar (fetchComIpConferido),
// no mesmo endereço que o socket usa: um DNS que troca de resposta no meio não passa. Em
// desenvolvimento e no e2e, WEBHOOKS_PERMITIR_LOCAL=1 libera http://localhost e IPs privados (o e2e
// sobe um receptor local). Nunca em produção.

// Faixas que um webhook nunca alcança. O BlockList confere o IPv4 mapeado em IPv6 (::ffff:7f00:1,
// ::ffff:127.0.0.1) contra as faixas IPv4; o IPv4 compatível (::7f00:1) e o traduzido
// (::ffff:0:7f00:1) ele não mapeia, então entram como faixas IPv6 inteiras.
const FAIXAS_IPV4: readonly (readonly [string, number])[] = [
  ["0.0.0.0", 8], // "esta rede"
  ["10.0.0.0", 8], // privada
  ["100.64.0.0", 10], // CGNAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local e metadados de nuvem
  ["172.16.0.0", 12], // privada
  ["192.0.0.0", 24], // IETF
  ["192.0.2.0", 24], // documentação
  ["192.88.99.0", 24], // relay 6to4
  ["192.168.0.0", 16], // privada
  ["198.18.0.0", 15], // testes de rede
  ["198.51.100.0", 24], // documentação
  ["203.0.113.0", 24], // documentação
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reservada e broadcast
];
const FAIXAS_IPV6: readonly (readonly [string, number])[] = [
  ["::", 96], // não especificado, loopback (::1) e IPv4 compatível
  ["::ffff:0:0:0", 96], // IPv4 traduzido
  ["64:ff9b::", 96], // NAT64
  ["64:ff9b:1::", 48], // NAT64 local
  ["100::", 64], // descarte
  ["2001::", 32], // Teredo
  ["2001:db8::", 32], // documentação
  ["2002::", 16], // 6to4
  ["fc00::", 7], // privada (ULA)
  ["fe80::", 10], // link-local
  ["fec0::", 10], // site-local (antiga)
  ["ff00::", 8], // multicast
];

const BLOQUEADOS = new BlockList();
for (const [rede, prefixo] of FAIXAS_IPV4) BLOQUEADOS.addSubnet(rede, prefixo, "ipv4");
for (const [rede, prefixo] of FAIXAS_IPV6) BLOQUEADOS.addSubnet(rede, prefixo, "ipv6");

/** Endereço que um webhook não pode alcançar (privado, reservado, loopback…). O que não é IP também conta. */
export function ipPrivado(ip: string): boolean {
  const semZona = ip.split("%")[0] ?? ""; // fe80::1%en0
  const versao = isIP(semZona);
  if (versao === 0) return true;
  try {
    return BLOQUEADOS.check(semZona, versao === 4 ? "ipv4" : "ipv6");
  } catch {
    return true;
  }
}

/** WEBHOOKS_PERMITIR_LOCAL=1 só em desenvolvimento e no e2e: nunca em produção. */
export function localPermitido(): boolean {
  return process.env.WEBHOOKS_PERMITIR_LOCAL === "1";
}

export type VerificacaoDeUrl = { ok: true; url: URL } | { ok: false; motivo: string };

/** Só a parte sem rede (formato, esquema, nomes proibidos, IP literal). */
export function analisarUrl(valor: string): VerificacaoDeUrl {
  let url: URL;
  try {
    url = new URL(valor);
  } catch {
    return { ok: false, motivo: "URL inválida" };
  }
  const local = localPermitido();
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) return { ok: false, motivo: "só https" };
  if (url.username || url.password) return { ok: false, motivo: "URL com usuário e senha" };
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return { ok: false, motivo: "sem host" };
  if (!local && (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host === "metadata.google.internal")) {
    return { ok: false, motivo: "host interno" };
  }
  // O new URL() já normaliza 2130706433, 0x7f.1 e [::ffff:127.0.0.1] (vira [::ffff:7f00:1])
  const semColchetes = host.replace(/^\[|\]$/g, "");
  if (!local && isIP(semColchetes) && ipPrivado(semColchetes)) return { ok: false, motivo: "IP privado" };
  return { ok: true, url };
}

/** Formato + DNS: todos os endereços resolvidos têm de ser públicos. */
export async function urlPermitida(valor: string, resolver: (host: string) => Promise<{ address: string }[]> = (host) => lookup(host, { all: true })): Promise<VerificacaoDeUrl> {
  const base = analisarUrl(valor);
  if (!base.ok) return base;
  if (localPermitido()) return base;
  const host = base.url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) return base; // já conferido em analisarUrl
  try {
    const enderecos = await resolver(host);
    if (enderecos.length === 0) return { ok: false, motivo: "DNS sem resposta" };
    if (enderecos.some((e) => ipPrivado(e.address))) return { ok: false, motivo: "o host resolve para um IP privado" };
    return base;
  } catch {
    return { ok: false, motivo: "DNS não resolveu o host" };
  }
}

// ─── conexão com o IP conferido (DNS rebinding) ───────────────────────────────

/** Código do erro quando o endereço da conexão cai numa faixa bloqueada. */
export const CODIGO_IP_BLOQUEADO = "RECRIA_IP_BLOQUEADO";

export type ResolverDeNomes = (host: string, retorno: (erro: NodeJS.ErrnoException | null, enderecos: LookupAddress[]) => void) => void;
const resolverDoSistema: ResolverDeNomes = (host, retorno) => lookupDoSistema(host, { all: true }, retorno);

function erroDeRede(mensagem: string, code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(mensagem), { code });
}

/**
 * `lookup` do socket: resolve o nome e recusa se QUALQUER endereço for bloqueado. O socket conecta
 * no endereço que este lookup devolve, então o IP conferido é o IP usado. Sem isto, o envio
 * resolveria o nome de novo depois do urlPermitida (e um DNS malicioso trocaria a resposta).
 */
export function criarLookupConferido(resolver: ResolverDeNomes = resolverDoSistema): LookupFunction {
  return (hostname, opcoes, retorno) => {
    resolver(hostname, (erro, enderecos) => {
      if (erro) return retorno(erro, "", 0);
      if (enderecos.some((e) => ipPrivado(e.address))) return retorno(erroDeRede(`o host ${hostname} resolve para um IP bloqueado`, CODIGO_IP_BLOQUEADO), "", 0);
      const pedida = opcoes.family === 4 || opcoes.family === "IPv4" ? 4 : opcoes.family === 6 || opcoes.family === "IPv6" ? 6 : 0;
      const lista = pedida ? enderecos.filter((e) => e.family === pedida) : enderecos;
      const [primeiro] = lista;
      if (!primeiro) return retorno(erroDeRede(`o host ${hostname} não tem endereço`, "ENOTFOUND"), "", 0);
      if (opcoes.all) return retorno(null, lista);
      retorno(null, primeiro.address, primeiro.family);
    });
  };
}

export const lookupConferido = criarLookupConferido();

/**
 * O `fetch` das automações (motor.ts): corpo em texto, sem seguir redirecionamento (3xx volta como
 * está) e só o status de volta (o corpo da resposta nunca é lido). A diferença para o fetch global
 * é o socket: cada endereço resolvido passa por `lookupConferido` na hora de conectar, e cada envio
 * abre uma conexão nova (agent: false), sem reaproveitar socket de outro envio.
 */
export function fetchComIpConferido(entrada: string | URL | Request, init: RequestInit = {}): Promise<Response> {
  let url: URL;
  try {
    url = new URL(entrada instanceof Request ? entrada.url : String(entrada));
  } catch {
    return Promise.reject(new TypeError("URL inválida"));
  }
  const local = localPermitido();
  const seguro = url.protocol === "https:";
  if (!seguro && !(local && url.protocol === "http:")) return Promise.reject(new TypeError("só https"));
  // IP literal não passa pelo lookup: confere aqui
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!local && isIP(host) && ipPrivado(host)) return Promise.reject(erroDeRede(`o endereço ${host} é bloqueado`, CODIGO_IP_BLOQUEADO));
  const corpo = typeof init.body === "string" ? init.body : undefined;
  if (init.body != null && corpo === undefined) return Promise.reject(new TypeError("o corpo do webhook precisa ser texto"));
  const cabecalhos: Record<string, string> = Object.fromEntries(new Headers(init.headers).entries());
  if (corpo !== undefined) cabecalhos["content-length"] = String(Buffer.byteLength(corpo));

  return new Promise<Response>((resolver, rejeitar) => {
    const pedido = (seguro ? pedidoHttps : pedidoHttp)(
      url,
      { method: init.method ?? "GET", headers: cabecalhos, agent: false, lookup: local ? undefined : lookupConferido, signal: init.signal ?? undefined },
      (resposta) => {
        resposta.resume(); // descarta o corpo
        const status = resposta.statusCode ?? 0;
        resolver(new Response(null, { status: status >= 200 && status <= 599 ? status : 502 }));
      },
    );
    pedido.on("error", rejeitar);
    pedido.end(corpo);
  });
}
