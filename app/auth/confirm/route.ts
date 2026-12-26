import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { criarClienteServidor } from "@/lib/supabase/server";
import { caminhoSeguro } from "@/lib/seguranca/site";

// Destino do link do e-mail quando o template PODE ser editado (SMTP próprio ou plano Pro) e usa
// token_hash (funciona em qualquer navegador). No plano grátis o e-mail padrão usa o link PKCE e
// cai em /auth/callback; aqui fica o caminho alternativo:
//   link mágico / confirmação:  {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&proximo=/
//   redefinição:                {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery
// Na redefinição a pessoa cai em Minha conta para criar a nova senha.
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const tokenHash = sp.get("token_hash");
  const tipo = sp.get("type") as EmailOtpType | null;
  const recuperacao = tipo === "recovery";
  const proximo = recuperacao ? "/configuracoes/conta?redefinir=1" : caminhoSeguro(sp.get("proximo") ?? sp.get("next"));
  const ir = (caminho: string) => NextResponse.redirect(new URL(caminho, request.url), { status: 307 });

  if (tokenHash && tipo) {
    const supabase = await criarClienteServidor();
    const { error } = await supabase.auth.verifyOtp({ type: tipo, token_hash: tokenHash });
    if (!error) return ir(proximo);
    console.error("[auth/confirm] verifyOtp:", error.message);
    return ir(recuperacao ? "/entrar?modo=esqueci&erro=link" : "/entrar?erro=link");
  }

  // O link padrão do Supabase (ConfirmationURL) chega aqui com ?code=; trata como o callback.
  const code = sp.get("code");
  if (code) {
    const supabase = await criarClienteServidor();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return ir(proximo);
    console.error("[auth/confirm] exchangeCodeForSession:", error.message);
  }

  return ir(recuperacao ? "/entrar?modo=esqueci&erro=link" : "/entrar?erro=link");
}
