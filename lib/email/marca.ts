import "server-only";
import { lerConfig } from "@/lib/recria/config";
import { escaparHtml } from "./resend";

// Topo dos e-mails do sistema: a logo em PNG (public/logo-email.png, gerado pela Recr.ia sobre fundo
// branco, porque o Gmail e o Outlook não mostram SVG) por URL ABSOLUTA, que precisa abrir fora do
// sistema. Por isso só com NEXT_PUBLIC_SITE_URL: sem ela (ou com localhost), o topo é o nome em texto.
// O ?v= muda a cada geração do sistema: o cache de imagens do Gmail não segura a logo antiga.

function sitePublico(): string | null {
  const fixa = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!fixa || /SEU-DOMINIO/i.test(fixa)) return null;
  try {
    const url = new URL(fixa);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.hostname === "localhost" || url.hostname.startsWith("127.")) return null;
    return fixa.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/** HTML do topo do e-mail (logo ou nome), para pôr antes do corpo. */
export function cabecalhoDoEmail(): string {
  const { nome, logo, gerado_em } = lerConfig();
  const site = sitePublico();
  if (site && logo.caminho_email) {
    const src = `${site}${logo.caminho_email}?v=${encodeURIComponent(gerado_em)}`;
    return `<p style="margin:0 0 24px"><img src="${escaparHtml(src)}" alt="${escaparHtml(nome)}" height="48" style="display:block;height:48px;width:auto;max-width:240px;border:0;outline:none;text-decoration:none"></p>`;
  }
  return `<p style="margin:0 0 24px;font-size:18px;font-weight:600;letter-spacing:-0.01em">${escaparHtml(nome)}</p>`;
}
