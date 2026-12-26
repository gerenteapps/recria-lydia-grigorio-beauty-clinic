import "server-only";
import { variavel } from "@/lib/seguranca/comum";

// E-mail transacional pela Resend, sem SDK: um POST em https://api.resend.com/emails.
// Opcional: sem RESEND_API_KEY o sistema segue (convite vira link para copiar; lembrete fica
// só no sino). EMAIL_DE é o remetente verificado na Resend (ex.: "Bem Viver <contato@seudominio.com.br>").

export interface Email {
  para: string | string[];
  assunto: string;
  html: string;
  texto?: string;
  responderPara?: string;
}

export type ResultadoDoEmail = { ok: true; id: string | null } | { ok: false; motivo: "desligado" | "recusado" | "rede"; detalhe?: string };

export function emailHabilitado(): boolean {
  return Boolean(variavel("RESEND_API_KEY") && variavel("EMAIL_DE"));
}

export async function enviarEmail(email: Email): Promise<ResultadoDoEmail> {
  const chave = variavel("RESEND_API_KEY");
  const de = variavel("EMAIL_DE");
  if (!chave || !de) return { ok: false, motivo: "desligado" };
  try {
    const resposta = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: de,
        to: Array.isArray(email.para) ? email.para : [email.para],
        subject: email.assunto,
        html: email.html,
        text: email.texto ?? email.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
        reply_to: email.responderPara,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!resposta.ok) {
      const detalhe = (await resposta.text().catch(() => "")).slice(0, 300);
      console.error("[email] Resend recusou:", resposta.status, detalhe);
      return { ok: false, motivo: "recusado", detalhe: `${resposta.status}` };
    }
    const corpo = (await resposta.json().catch(() => ({}))) as { id?: string };
    return { ok: true, id: corpo.id ?? null };
  } catch (e) {
    console.error("[email] falha de rede:", e instanceof Error ? e.message : e);
    return { ok: false, motivo: "rede" };
  }
}

/** Escapa texto para entrar no HTML do e-mail. */
export function escaparHtml(texto: string): string {
  return texto.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}
