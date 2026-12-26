import type { SupabaseClient } from "@supabase/supabase-js";
import type { ClienteUazapi } from "./uazapi";

// O nome e a foto do contato no WhatsApp (0012, o card do lead), como o Venttur: busca no
// POST /chat/details quando o lead nasce pelo webhook, no botão "Atualizar foto do WhatsApp" e ao abrir
// o card com a foto de mais de 7 dias. O lead que se chama só o telefone ganha o nome do WhatsApp.

export const DIAS_DA_FOTO = 7;

/** O nome é só o telefone (o lead nasceu de uma mensagem do celular, sem o nome do contato)? */
export function nomeEhTelefone(nome: string | null | undefined, telefone?: string | null): boolean {
  const n = (nome ?? "").trim();
  if (!n) return true;
  const soDigitos = n.replace(/\D/g, "");
  if (/^\+?[\d\s().-]+$/.test(n) && soDigitos.length >= 8) return true;
  return !!telefone && soDigitos.length >= 8 && telefone.replace(/\D/g, "").endsWith(soDigitos);
}

/** A foto está velha (ou nunca foi buscada)? */
export function fotoVelha(buscadaEm: string | null | undefined, agora = new Date()): boolean {
  if (!buscadaEm) return true;
  const t = new Date(buscadaEm).getTime();
  return Number.isNaN(t) || agora.getTime() - t > DIAS_DA_FOTO * 24 * 3_600_000;
}

export async function atualizarContatoDoLead(admin: SupabaseClient, whatsapp: ClienteUazapi, leadId: string, opcoes: { forcar?: boolean } = {}): Promise<{ mudou: boolean; foto: string | null }> {
  const { data } = await admin.from("lead").select("id, nome, telefone, telefone_chave, foto_url, foto_buscada_em").eq("id", leadId).maybeSingle();
  const lead = data as { id: string; nome: string; telefone: string | null; telefone_chave: string | null; foto_url: string | null; foto_buscada_em: string | null } | null;
  if (!lead?.telefone_chave) return { mudou: false, foto: null };
  if (!opcoes.forcar && !fotoVelha(lead.foto_buscada_em)) return { mudou: false, foto: lead.foto_url };
  const detalhes = await whatsapp.detalhesDoContato(lead.telefone_chave);
  const mudanca: Record<string, unknown> = { foto_url: detalhes.foto, foto_buscada_em: new Date().toISOString() };
  if (detalhes.nome && nomeEhTelefone(lead.nome, lead.telefone ?? lead.telefone_chave)) mudanca.nome = detalhes.nome;
  await admin.from("lead").update(mudanca).eq("id", lead.id);
  return { mudou: detalhes.foto !== lead.foto_url || "nome" in mudanca, foto: detalhes.foto };
}
