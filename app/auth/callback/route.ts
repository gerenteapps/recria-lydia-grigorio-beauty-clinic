import { NextResponse, type NextRequest } from "next/server";
import { criarClienteServidor } from "@/lib/supabase/server";
import { caminhoSeguro } from "@/lib/seguranca/site";

// Volta do link do e-mail (fluxo PKCE do @supabase/ssr): o Supabase redireciona para
// /auth/callback?code=…&voltar=/crm. O code_verifier está num cookie deste navegador (gravado
// quando a pessoa pediu o link), então o link só abre a sessão no mesmo navegador.
// Serve ao link de acesso, à confirmação do cadastro e à redefinição de senha
// (voltar=/configuracoes/conta?redefinir=1). Erros voltam para /entrar com o motivo.
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const voltar = caminhoSeguro(sp.get("voltar") ?? sp.get("proximo") ?? sp.get("next"));
  const recuperacao = voltar.startsWith("/configuracoes/conta") && voltar.includes("redefinir=1");
  const ir = (caminho: string) => NextResponse.redirect(new URL(caminho, request.url), { status: 307 });
  const paraEntrar = (erro: string) => {
    const q = new URLSearchParams({ erro });
    if (recuperacao) q.set("modo", "esqueci");
    else if (voltar !== "/") q.set("proximo", voltar);
    return ir(`/entrar?${q.toString()}`);
  };

  const code = sp.get("code");
  if (!code) {
    console.warn("[auth/callback] sem code:", sp.get("error_code") ?? sp.get("error"), sp.get("error_description"));
    return paraEntrar("link");
  }
  const supabase = await criarClienteServidor();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (!error) return ir(voltar);
  console.error("[auth/callback] exchangeCodeForSession:", error.code ?? "", error.message);
  // Sem o cookie do verificador: o link foi aberto noutro navegador ou aplicativo de e-mail
  if (/code verifier|code_verifier|flow state|flow_state|bad_code_verifier/i.test(`${error.code ?? ""} ${error.message}`)) return paraEntrar("navegador");
  return paraEntrar("link");
}
