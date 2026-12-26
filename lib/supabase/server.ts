import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { chavePublicaSupabase, urlSupabase } from "./env";
import { opcoesDeFetch } from "./medir";

// Cliente do servidor (Server Components, Server Actions e Route Handlers),
// com a sessão do usuário lida dos cookies. Tudo passa pela RLS.
export async function criarClienteServidor() {
  const armazem = await cookies();
  return createServerClient(urlSupabase(), chavePublicaSupabase(), {
    ...opcoesDeFetch("servidor"),
    cookies: {
      getAll() {
        return armazem.getAll();
      },
      setAll(novos) {
        try {
          for (const { name, value, options } of novos) {
            armazem.set(name, value, options);
          }
        } catch {
          // Em Server Component não dá para gravar cookie; o proxy.ts renova a sessão.
        }
      },
    },
  });
}

/** Nome antigo (ventture-academy); igual a criarClienteServidor. */
export const criarClienteDoServidor = criarClienteServidor;
