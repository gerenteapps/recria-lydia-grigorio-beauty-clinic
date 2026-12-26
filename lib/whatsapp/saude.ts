import type { SupabaseClient } from "@supabase/supabase-js";
import type { ClienteUazapi, EstadoDoNumero } from "./uazapi";

// A conferência do número a cada 5 min (pelo cron): estado e número na tabela whatsapp_canal; 3
// falhas seguidas (desconectado ou UAZAPI fora) avisam os admins no sino, no máximo 1 vez por dia.
// Mensagem chegando nos últimos 10 min conta como vivo (como o whatsapp-health-worker do Venttur).

const FALHAS_PARA_AVISAR = 3;

export async function atualizarEstadoDoCanal(admin: SupabaseClient, estado: EstadoDoNumero, numero?: string | null): Promise<void> {
  const agora = new Date().toISOString();
  const { data } = await admin.from("whatsapp_canal").select("empresa_id, estado").limit(1).maybeSingle();
  const canal = data as { empresa_id: string; estado: string } | null;
  if (!canal) return;
  const mudanca: Record<string, unknown> = { estado, ultimo_evento_em: agora };
  if (estado === "conectado") {
    mudanca.falhas_de_saude = 0;
    if (canal.estado !== "conectado") mudanca.conectado_em = agora;
    if (numero) mudanca.numero = numero;
  }
  if (estado === "desconectado" && canal.estado !== "desconectado") mudanca.desconectado_em = agora;
  await admin.from("whatsapp_canal").update(mudanca).eq("empresa_id", canal.empresa_id);
}

export async function conferirNumero(admin: SupabaseClient, cliente: ClienteUazapi, agora = new Date()): Promise<{ estado: EstadoDoNumero | "erro"; avisou: boolean }> {
  const { data } = await admin.from("whatsapp_canal").select("empresa_id, estado, falhas_de_saude, aviso_enviado_em").limit(1).maybeSingle();
  const canal = data as { empresa_id: string; estado: string; falhas_de_saude: number; aviso_enviado_em: string | null } | null;
  if (!canal) return { estado: "erro", avisou: false };
  let estado: EstadoDoNumero | "erro";
  let numero: string | null = null;
  try {
    ({ estado, numero } = await cliente.situacao());
  } catch {
    estado = "erro";
  }
  if (estado !== "conectado") {
    // mensagem recente prova que o número está vivo (a UAZAPI às vezes responde devagar)
    const { count } = await admin.from("mensagem").select("id", { count: "exact", head: true }).eq("direcao", "entrada").gte("criado_em", new Date(agora.getTime() - 10 * 60_000).toISOString());
    if ((count ?? 0) > 0) estado = "conectado";
  }
  const falhas = estado === "conectado" ? 0 : canal.falhas_de_saude + 1;
  const mudanca: Record<string, unknown> = { saude_conferida_em: agora.toISOString(), falhas_de_saude: falhas };
  if (estado !== "erro") {
    mudanca.estado = estado;
    if (estado === "conectado" && numero) mudanca.numero = numero;
    if (estado === "conectado" && canal.estado !== "conectado") mudanca.conectado_em = agora.toISOString();
    if (estado === "desconectado" && canal.estado !== "desconectado") mudanca.desconectado_em = agora.toISOString();
  }
  let avisou = false;
  const ultimoAviso = canal.aviso_enviado_em ? new Date(canal.aviso_enviado_em).getTime() : 0;
  if (falhas >= FALHAS_PARA_AVISAR && agora.getTime() - ultimoAviso > 24 * 60 * 60_000) {
    const { data: admins } = await admin.from("usuario").select("id").eq("empresa_id", canal.empresa_id).eq("papel", "admin").eq("ativo", true);
    const linhas = ((admins ?? []) as { id: string }[]).map((a) => ({
      empresa_id: canal.empresa_id,
      usuario_id: a.id,
      tipo: "whatsapp_desconectado",
      titulo: "O WhatsApp do sistema desconectou",
      corpo: "As mensagens, os lembretes e a IA param até você conectar o número de novo pelo QR code.",
      link: "/configuracoes/whatsapp",
    }));
    if (linhas.length) await admin.from("notificacao").insert(linhas);
    mudanca.aviso_enviado_em = agora.toISOString();
    avisou = linhas.length > 0;
  }
  await admin.from("whatsapp_canal").update(mudanca).eq("empresa_id", canal.empresa_id);
  return { estado, avisou };
}
