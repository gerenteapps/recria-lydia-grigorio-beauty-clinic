"use server";

import { revalidatePath } from "next/cache";
import { exigirUsuario } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

// Marca como lidos os avisos da pessoa (a RLS e o grant só deixam mexer em `lida_em` das próprias).
export async function marcarAvisosComoLidos(): Promise<{ ok: boolean }> {
  const usuario = await exigirUsuario();
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("notificacao").update({ lida_em: new Date().toISOString() }).eq("usuario_id", usuario.id).is("lida_em", null);
  if (error) return { ok: false };
  revalidatePath("/", "layout");
  return { ok: true };
}
