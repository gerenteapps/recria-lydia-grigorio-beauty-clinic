"use client";

import { createBrowserClient } from "@supabase/ssr";
import { chavePublicaSupabase, urlSupabase } from "./env";

// Cliente do navegador: usa a chave pública e a sessão dos cookies. Tudo passa pela RLS.
// Com `keepalive`, a requisição sobrevive ao fechamento da aba (batida de saída da sala).
export function criarClienteDoNavegador(opcoes: { keepalive?: boolean } = {}) {
  return createBrowserClient(urlSupabase(), chavePublicaSupabase(), {
    global: opcoes.keepalive
      ? { fetch: (entrada, init) => fetch(entrada, { ...init, keepalive: true }) }
      : undefined,
  });
}
