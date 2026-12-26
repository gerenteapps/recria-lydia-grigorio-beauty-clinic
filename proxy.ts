import type { NextRequest } from "next/server";
import { atualizarSessao } from "@/lib/supabase/proxy";

// Roda antes de cada página: renova a sessão do Supabase e manda quem não está logado
// para /entrar (públicas: /entrar, /criar-conta, /convite/*, /auth/*). Não decide
// permissão (isso é RLS + lib/auth). Fora do matcher: healthz, webhooks e tarefas —
// nenhum tem sessão e um 307 para /entrar seria lido pelo pg_cron ou pela AbacatePay como falha.
export async function proxy(request: NextRequest) {
  return atualizarSessao(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon\\.|api/healthz|api/webhooks|api/tarefas|fontes/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|woff2?)$).*)",
  ],
};
