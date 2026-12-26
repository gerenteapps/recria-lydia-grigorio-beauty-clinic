// Telefone do WhatsApp no lado do app. A chave de busca (55 + DDD + número, celular com o 9) é do
// banco (fn_chave_do_telefone, 0010): aqui só o que a tela e o envio precisam.

/** "5511999998888" → "+55 11 99999-8888"; o que não for do Brasil volta com "+" e os dígitos. */
export function formatarTelefone(chave: string | null | undefined): string {
  const d = (chave ?? "").replace(/\D/g, "");
  if (!d) return "";
  if (d.length === 13 && d.startsWith("55")) return `+55 ${d.slice(2, 4)} ${d.slice(4, 9)}-${d.slice(9)}`;
  if (d.length === 12 && d.startsWith("55")) return `+55 ${d.slice(2, 4)} ${d.slice(4, 8)}-${d.slice(8)}`;
  return `+${d}`;
}

/** O id da mensagem como a UAZAPI manda em lugares diferentes ("dono:ID" ou "ID") → "ID". */
export function idDaMensagem(id: unknown): string | null {
  if (id === null || id === undefined) return null;
  const s = String(id).trim();
  if (!s) return null;
  const i = s.lastIndexOf(":");
  const curto = i >= 0 ? s.slice(i + 1) : s;
  return curto.slice(0, 200) || null;
}

/** "5511999998888@s.whatsapp.net" / "5511999998888:12@…" → "5511999998888"; grupo, lista e canal → null. */
export function telefoneDoJid(jid: unknown): string | null {
  if (typeof jid !== "string") return null;
  const s = jid.trim().toLowerCase();
  if (!s || /@g\.us|@broadcast|@newsletter/.test(s)) return null;
  const digitos = s.split("@")[0]!.split(":")[0]!.replace(/\D/g, "");
  return digitos.length >= 10 && digitos.length <= 15 ? digitos : null;
}
