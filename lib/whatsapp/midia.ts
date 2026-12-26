import type { SupabaseClient } from "@supabase/supabase-js";
import { permiteLocal } from "./config";
import type { ClienteUazapi } from "./uazapi";

// A mídia que chega pelo WhatsApp: a UAZAPI devolve um link que vale 2 dias (/message/download), então
// o arquivo vai para o Storage do sistema (bucket privado "whatsapp", caminho <lead>/<mensagem>.<ext>)
// e a tela abre por URL assinada. A mensagem já está gravada antes (midia_status = pendente): se a
// função for cortada no meio, o cron tenta de novo (até 5 vezes).

export const BUCKET_DO_WHATSAPP = "whatsapp";
export const LIMITE_DA_MIDIA = 25 * 1024 * 1024;
const TENTATIVAS = 5;

const EXTENSOES: Record<string, string> = {
  "audio/ogg": "ogg",
  "audio/webm": "webm",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/aac": "aac",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/3gpp": "3gp",
  "application/pdf": "pdf",
};

export function extensaoDoMime(mime: string | null | undefined): string {
  const base = (mime ?? "").split(";")[0]!.trim().toLowerCase();
  return EXTENSOES[base] ?? "bin";
}

async function lerAteOLimite(resposta: Response): Promise<Uint8Array> {
  const declarado = Number(resposta.headers.get("content-length") ?? "0");
  if (declarado > LIMITE_DA_MIDIA) throw new Error("arquivo maior que 25 MB");
  if (!resposta.body) return new Uint8Array(await resposta.arrayBuffer());
  const leitor = resposta.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > LIMITE_DA_MIDIA) {
      await leitor.cancel();
      throw new Error("arquivo maior que 25 MB");
    }
    partes.push(value);
  }
  const saida = new Uint8Array(total);
  let i = 0;
  for (const p of partes) {
    saida.set(p, i);
    i += p.byteLength;
  }
  return saida;
}

export type ResultadoDaMidia = "pronta" | "pendente" | "falhou" | "ignorada";

export async function guardarMidiaDaMensagem(
  admin: SupabaseClient,
  cliente: ClienteUazapi,
  mensagemId: string,
  opcoes: { fetch?: typeof fetch } = {},
): Promise<ResultadoDaMidia> {
  const { data: m } = await admin.from("mensagem").select("id, lead_id, id_externo, midia_status, midia_tentativas").eq("id", mensagemId).maybeSingle();
  const linha = m as { id: string; lead_id: string; id_externo: string | null; midia_status: string; midia_tentativas: number } | null;
  if (!linha || linha.midia_status !== "pendente" || !linha.id_externo) return "ignorada";
  try {
    const { url, mime } = await cliente.baixarMidia(linha.id_externo);
    if (!/^https:\/\//i.test(url) && !(permiteLocal() && /^http:\/\/(localhost|127\.0\.0\.1)[:/]/i.test(url))) throw new Error("link da mídia fora de https");
    const resposta = await (opcoes.fetch ?? fetch)(url, { signal: AbortSignal.timeout(30_000), cache: "no-store" });
    if (!resposta.ok) throw new Error(`download ${resposta.status}`);
    const bytes = await lerAteOLimite(resposta);
    const tipo = mime ?? resposta.headers.get("content-type") ?? "application/octet-stream";
    const caminho = `${linha.lead_id}/${linha.id}.${extensaoDoMime(tipo)}`;
    const { error: e1 } = await admin.storage.from(BUCKET_DO_WHATSAPP).upload(caminho, bytes, { contentType: tipo, upsert: true });
    if (e1) throw new Error(`storage: ${e1.message}`);
    await admin.from("mensagem").update({ midia_status: "pronta", midia_caminho: caminho, midia_mime: tipo.slice(0, 120), midia_tentativas: linha.midia_tentativas + 1 }).eq("id", linha.id);
    return "pronta";
  } catch {
    const tentativas = linha.midia_tentativas + 1;
    const status = tentativas >= TENTATIVAS ? "falhou" : "pendente";
    await admin.from("mensagem").update({ midia_status: status, midia_tentativas: tentativas }).eq("id", linha.id);
    return status;
  }
}

/** O cron tenta de novo as mídias que ficaram pendentes (função cortada, UAZAPI fora). */
export async function guardarMidiasPendentes(admin: SupabaseClient, cliente: ClienteUazapi, limite = 5): Promise<number> {
  const { data } = await admin
    .from("mensagem")
    .select("id")
    .eq("midia_status", "pendente")
    .lt("midia_tentativas", TENTATIVAS)
    .lt("criado_em", new Date(Date.now() - 60_000).toISOString())
    .order("criado_em", { ascending: true })
    .limit(limite);
  let prontas = 0;
  for (const m of (data ?? []) as { id: string }[]) if ((await guardarMidiaDaMensagem(admin, cliente, m.id)) === "pronta") prontas++;
  return prontas;
}

export async function urlAssinada(admin: SupabaseClient, caminho: string, segundos = 3600): Promise<string | null> {
  const { data } = await admin.storage.from(BUCKET_DO_WHATSAPP).createSignedUrl(caminho, segundos);
  return data?.signedUrl ?? null;
}
