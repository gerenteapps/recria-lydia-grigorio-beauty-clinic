import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { liberadoNaTroca, pedeTrocaDeSenha, URL_DA_TROCA_DE_SENHA } from "@/lib/auth/troca-de-senha";
import { chavePublicaSupabase, urlSupabase } from "./env";
import { opcoesDeFetch } from "./medir";

// Rotas que não exigem login. /convite/[token] fica aberta mesmo logado (a página explica).
const PUBLICAS = [/^\/entrar$/, /^\/criar-conta$/, /^\/convite\/[^/]+$/, /^\/auth\//];
// Logado nestas, vai para o Início
const SO_DESLOGADO = [/^\/entrar$/, /^\/criar-conta$/];

export function rotaPublica(caminho: string): boolean {
  return PUBLICAS.some((re) => re.test(caminho));
}

export async function atualizarSessao(request: NextRequest) {
  // Os Server Components não veem a URL: o caminho vai num cabeçalho interno
  request.headers.set("x-caminho", request.nextUrl.pathname + request.nextUrl.search);
  let resposta = NextResponse.next({ request });

  const supabase = createServerClient(urlSupabase(), chavePublicaSupabase(), {
    ...opcoesDeFetch("proxy"),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(novos) {
        for (const { name, value } of novos) request.cookies.set(name, value);
        resposta = NextResponse.next({ request });
        for (const { name, value, options } of novos) resposta.cookies.set(name, value, options);
      },
    },
  });

  // getClaims valida a assinatura do JWT localmente (JWKS em memória) e renova a sessão
  // quando ela vence; getUser iria ao Auth em cada pedido e getSession não validaria nada.
  const { data } = await supabase.auth.getClaims();
  const logado = Boolean(data?.claims?.sub);
  const caminho = request.nextUrl.pathname;

  // Senha temporária (Administração ou publicação): só Minha conta abre até criar a própria. Só GET e
  // HEAD (um POST é Server Action; com o menu escondido não há outra tela para chamar uma).
  if (logado && pedeTrocaDeSenha(data?.claims) && !liberadoNaTroca(caminho) && (request.method === "GET" || request.method === "HEAD")) {
    const url = request.nextUrl.clone();
    const [rota, busca] = URL_DA_TROCA_DE_SENHA.split("?");
    url.pathname = rota!;
    url.search = `?${busca}`;
    return NextResponse.redirect(url);
  }

  if (!logado && !rotaPublica(caminho)) {
    const url = request.nextUrl.clone();
    url.pathname = "/entrar";
    url.search = caminho !== "/" ? `?proximo=${encodeURIComponent(caminho)}` : "";
    return NextResponse.redirect(url);
  }

  if (logado && SO_DESLOGADO.some((re) => re.test(caminho))) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return resposta;
}
