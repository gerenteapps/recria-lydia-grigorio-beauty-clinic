import "server-only";
import { unstable_cache } from "next/cache";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import type { LinhaDaAparencia } from "./aparencia";

// A leitura da linha da aparência ao vivo (0011) para o layout, com cache de 1 s: a troca feita pelo
// Studio aparece em 1 a 2 s e as páginas continuam sem uma consulta a mais em cada visita. Sem a
// tabela (sistema que ainda não recebeu a 0011), sem as chaves ou com erro: null (fica o tema.css).
export const lerAparencia = unstable_cache(
  async (): Promise<LinhaDaAparencia | null> => {
    try {
      const { data, error } = await criarClienteAdmin().from("aparencia").select("variaveis_claro, variaveis_escuro, tema_padrao").limit(1).maybeSingle();
      if (error) return null;
      return (data as LinhaDaAparencia | null) ?? null;
    } catch {
      return null;
    }
  },
  ["recria-aparencia"],
  { revalidate: 1, tags: ["aparencia"] },
);
