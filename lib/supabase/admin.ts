import "server-only";
import { createClient } from "@supabase/supabase-js";
import { chaveSecretaSupabase, urlSupabase } from "./env";

// Cliente com a chave secreta: passa por cima da RLS. Só para operações de
// administração no servidor (criar usuário, assinar link, gerar PDF).
// Nunca importe este módulo de um componente de cliente.
export function criarClienteAdmin() {
  return createClient(urlSupabase(), chaveSecretaSupabase(), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
