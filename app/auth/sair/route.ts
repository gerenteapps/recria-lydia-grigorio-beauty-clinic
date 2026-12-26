import { NextResponse, type NextRequest } from "next/server";
import { criarClienteServidor } from "@/lib/supabase/server";

// Sair é POST (formulário), nunca GET: evita que um link externo derrube a sessão. A exceção é o
// GET com ?motivo=sem_cadastro|desativado, que lib/auth usa para sair e explicar sem entrar em loop.
const MOTIVOS = new Set(["sem_cadastro", "desativado"]);

async function sair(request: NextRequest, motivo?: string | null) {
  const supabase = await criarClienteServidor();
  await supabase.auth.signOut();
  const destino = new URL(motivo && MOTIVOS.has(motivo) ? `/entrar?erro=${motivo}` : "/entrar", request.url);
  return NextResponse.redirect(destino, { status: 303 });
}

export async function POST(request: NextRequest) {
  return sair(request);
}

export async function GET(request: NextRequest) {
  const motivo = request.nextUrl.searchParams.get("motivo");
  if (!motivo || !MOTIVOS.has(motivo)) return NextResponse.json({ ok: false, erro: "use POST" }, { status: 405, headers: { Allow: "POST" } });
  return sair(request, motivo);
}
