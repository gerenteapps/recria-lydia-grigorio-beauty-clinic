import type { SupabaseClient } from "@supabase/supabase-js";
import { BUCKET_DO_WHATSAPP, urlAssinada } from "./midia";
import { ErroDaUazapi, type ClienteUazapi, type TipoDeMidia } from "./uazapi";

// Mandar uma mensagem ao lead: grava como "enviando" (a tela já gravou a dela pela RLS; a IA, os
// lembretes e as automações gravam aqui), manda pela UAZAPI uma vez só e marca "enviada" com o id
// do WhatsApp, ou "erro" com o motivo. Arquivo vai por URL assinada do Storage (10 min): a Vercel
// corta corpos acima de 4,5 MB, então nada de base64.

export type AutorDoEnvio = "usuario" | "ia" | "automacao" | "sistema";

export interface PedidoDeEnvio {
  leadId: string;
  texto?: string | null;
  anexo?: { caminho: string; tipo: TipoDeMidia; nome?: string | null; mime?: string | null } | null;
  autor: AutorDoEnvio;
  autorId?: string | null;
  /** A linha que a tela já gravou (status enviando). */
  mensagemId?: string | null;
  /** "Digitando…" antes de mandar (só texto; teto 10 s). */
  atrasoMs?: number;
  /** Lembretes e automações respeitam o "não quero mensagens automáticas" do lead. */
  respeitarOptout?: boolean;
}

export type ResultadoDoEnvio = { ok: true; mensagemId: string; idExterno: string | null } | { ok: false; erro: string; mensagemId: string | null };

const TIPO_DA_MENSAGEM: Record<TipoDeMidia, string> = { image: "imagem", video: "video", document: "documento", audio: "audio", ptt: "audio" };

export async function enviarAoLead(admin: SupabaseClient, cliente: ClienteUazapi, p: PedidoDeEnvio): Promise<ResultadoDoEnvio> {
  const texto = p.texto?.trim() ? p.texto.trim().slice(0, 4000) : null;
  if (!texto && !p.anexo) return { ok: false, erro: "Mensagem vazia.", mensagemId: p.mensagemId ?? null };
  const { data: l } = await admin.from("lead").select("id, empresa_id, telefone_chave, whatsapp_optout").eq("id", p.leadId).maybeSingle();
  const lead = l as { id: string; empresa_id: string; telefone_chave: string | null; whatsapp_optout: boolean } | null;
  if (!lead) return { ok: false, erro: "Lead não encontrado.", mensagemId: p.mensagemId ?? null };
  if (!lead.telefone_chave) return { ok: false, erro: "Este lead não tem telefone.", mensagemId: p.mensagemId ?? null };
  if (p.respeitarOptout && lead.whatsapp_optout) return { ok: false, erro: "O lead pediu para não receber mensagens automáticas.", mensagemId: p.mensagemId ?? null };

  let mensagemId = p.mensagemId ?? null;
  if (!mensagemId) {
    const { data, error } = await admin
      .from("mensagem")
      .insert({
        empresa_id: lead.empresa_id,
        lead_id: lead.id,
        direcao: "saida",
        autor: p.autor,
        autor_id: p.autorId ?? null,
        tipo: p.anexo ? TIPO_DA_MENSAGEM[p.anexo.tipo] : "texto",
        texto,
        midia_caminho: p.anexo?.caminho ?? null,
        midia_mime: p.anexo?.mime ?? null,
        midia_nome: p.anexo?.nome ?? null,
        midia_status: p.anexo ? "pronta" : "nenhuma",
        status: "enviando",
      })
      .select("id")
      .single();
    if (error || !data) return { ok: false, erro: "Não deu para gravar a mensagem.", mensagemId: null };
    mensagemId = (data as { id: string }).id;
  }

  try {
    let id: string | null;
    if (p.anexo) {
      const url = await urlAssinada(admin, p.anexo.caminho, 600);
      if (!url) throw new ErroDaUazapi("O arquivo não está no Storage.", null);
      ({ id } = await cliente.enviarMidia(lead.telefone_chave, { tipo: p.anexo.tipo, url, legenda: texto ?? undefined, nome: p.anexo.nome ?? undefined, mime: p.anexo.mime ?? undefined }));
    } else {
      ({ id } = await cliente.enviarTexto(lead.telefone_chave, texto!, { atrasoMs: p.atrasoMs }));
    }
    await admin.from("mensagem").update({ status: "enviada", id_externo: id, enviada_em: new Date().toISOString(), erro: null }).eq("id", mensagemId);
    return { ok: true, mensagemId, idExterno: id };
  } catch (e) {
    const erro = e instanceof Error ? e.message.slice(0, 500) : "falha no envio";
    await admin.from("mensagem").update({ status: "erro", erro }).eq("id", mensagemId);
    return { ok: false, erro, mensagemId };
  }
}

export { BUCKET_DO_WHATSAPP };
