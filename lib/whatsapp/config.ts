// O número do sistema na UAZAPI do criador. A publicação da Recr.ia cria a instância com o token de
// administrador (que fica só no Studio) e grava aqui só o endereço do servidor e o token da instância:
//   UAZAPI_URL               https://<servidor>.uazapi.com (ou .orkesio.dev)
//   UAZAPI_INSTANCIA_TOKEN   o token da instância (header `token` da API)
// Sem as duas, o WhatsApp do CRM fica desligado e a tela diz o que falta.

export interface ConfigDoWhatsapp {
  base: string;
  token: string;
}

/**
 * O e2e (next start, que roda com NODE_ENV=production) fala com uma UAZAPI falsa no localhost:
 * WHATSAPP_PERMITIR_LOCAL=1, nunca na produção da Vercel (VERCEL_ENV=production).
 */
export function permiteLocal(env: Record<string, string | undefined> = process.env): boolean {
  return env.WHATSAPP_PERMITIR_LOCAL === "1" && env.VERCEL_ENV !== "production";
}

/** Só servidores da UAZAPI (https://*.uazapi.com ou https://*.orkesio.dev, os da Orkesio), como no Studio; o e2e libera o localhost. */
export function baseValida(valor: string, env: Record<string, string | undefined> = process.env): string | null {
  let url: URL;
  try {
    url = new URL(valor.trim());
  } catch {
    return null;
  }
  const local = permiteLocal(env) && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
  if (local && (url.protocol === "http:" || url.protocol === "https:")) return url.origin;
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.(uazapi\.com|orkesio\.dev)$/i.test(url.hostname)) return null;
  return url.origin;
}

export function configDoWhatsapp(env: Record<string, string | undefined> = process.env): ConfigDoWhatsapp | null {
  const base = env.UAZAPI_URL?.trim();
  const token = env.UAZAPI_INSTANCIA_TOKEN?.trim();
  if (!base || !token || /^(COLE|TROQUE|SEU-|exemplo)/i.test(token)) return null;
  const origem = baseValida(base, env);
  if (!origem) return null;
  return { base: origem, token };
}

/** O que falta para o WhatsApp funcionar (para a tela de configurações). */
export function oQueFaltaNoWhatsapp(env: Record<string, string | undefined> = process.env): string[] {
  const falta: string[] = [];
  if (!env.UAZAPI_URL?.trim()) falta.push("UAZAPI_URL");
  else if (!baseValida(env.UAZAPI_URL, env)) falta.push("UAZAPI_URL (precisa ser https://<servidor>.uazapi.com ou .orkesio.dev)");
  if (!env.UAZAPI_INSTANCIA_TOKEN?.trim()) falta.push("UAZAPI_INSTANCIA_TOKEN");
  return falta;
}
