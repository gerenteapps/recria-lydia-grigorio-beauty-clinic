import "server-only";
import { criarClienteServidor } from "@/lib/supabase/server";

// O sino do topo: os avisos da pessoa logada (tabela `notificacao` da 0001, gravada pelas
// automações "Avisar no sino", pelos lembretes da agenda e pelo webhook das assinaturas).
// A RLS só deixa ler as próprias; nunca derruba o shell (erro = sino vazio).

export interface Notificacao {
  id: number;
  titulo: string;
  corpo: string | null;
  link: string | null;
  lida: boolean;
  criado_em: string;
}

export interface Sino {
  itens: Notificacao[];
  naoLidas: number;
}

export const SINO_VAZIO: Sino = { itens: [], naoLidas: 0 };

export async function lerSino(usuarioId: string, limite = 8): Promise<Sino> {
  try {
    const supabase = await criarClienteServidor();
    const [lista, contagem] = await Promise.all([
      supabase.from("notificacao").select("id, titulo, corpo, link, lida_em, criado_em").eq("usuario_id", usuarioId).order("criado_em", { ascending: false }).limit(limite),
      supabase.from("notificacao").select("id", { count: "exact", head: true }).eq("usuario_id", usuarioId).is("lida_em", null),
    ]);
    if (lista.error) return SINO_VAZIO;
    const itens = ((lista.data ?? []) as { id: number; titulo: string; corpo: string | null; link: string | null; lida_em: string | null; criado_em: string }[]).map((n) => ({
      id: n.id,
      titulo: n.titulo,
      corpo: n.corpo,
      link: n.link,
      lida: Boolean(n.lida_em),
      criado_em: n.criado_em,
    }));
    return { itens, naoLidas: contagem.count ?? itens.filter((n) => !n.lida).length };
  } catch {
    return SINO_VAZIO;
  }
}
