// Endereço público do sistema e caminhos internos seguros. Lidos no servidor e no cliente.

/** URL pública sem barra no fim. Cai no host da requisição quando a variável não existe. */
export function urlDoSite(cabecalhos?: { get(nome: string): string | null }): string {
  const fixa = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (fixa && !/SEU-DOMINIO/i.test(fixa)) return fixa.replace(/\/+$/, "");
  const host = cabecalhos?.get("x-forwarded-host") ?? cabecalhos?.get("host") ?? "localhost:3500";
  const proto = cabecalhos?.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Endereço do Studio Recr.ia (CSP frame-ancestors, link "mude pela Recr.ia", selo). */
export function urlDoStudio(): string {
  const v = process.env.STUDIO_URL?.trim() ?? process.env.NEXT_PUBLIC_STUDIO_URL?.trim();
  return (v && !/SEU-DOMINIO/i.test(v) ? v : "http://localhost:3400").replace(/\/+$/, "");
}

/** Mostra o selo "feito com Recr.ia"? Só RECRIA_SELO=0|false|nao esconde (plano pago). */
export function seloLigado(): boolean {
  const v = (process.env.RECRIA_SELO ?? process.env.NEXT_PUBLIC_RECRIA_SELO ?? "").trim().toLowerCase();
  return !["0", "false", "nao", "não", "off"].includes(v);
}

/**
 * Só aceita caminhos internos ("/crm"), nunca "//evil", "https://…" nem truques de
 * controle: o navegador apaga TAB e quebras de linha antes de resolver a URL, então
 * "/\t/evil.com" viraria "//evil.com". Qualquer caractere de controle ou espaço
 * invalida; no fim, a URL resolvida tem de continuar na mesma origem.
 */
export function caminhoSeguro(valor: string | null | undefined, padrao = "/"): string {
  if (!valor) return padrao;
  if (/[\u0000- \u007f-\u009f\s\\]/.test(valor)) return padrao;
  if (!valor.startsWith("/") || valor.startsWith("//") || valor.startsWith("/\\")) return padrao;
  try {
    const url = new URL(valor, "http://interno.invalid");
    if (url.origin !== "http://interno.invalid" || !url.pathname.startsWith("/")) return padrao;
  } catch {
    return padrao;
  }
  return valor;
}
