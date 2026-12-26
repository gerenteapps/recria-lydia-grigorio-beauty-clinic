"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";
import { caminhoSeguro, urlDoSite } from "@/lib/seguranca/site";
import { intervaloPorEmail, ipDoPedido, limiteDeCodigo, limiteDeCodigoPorIp, limiteDeEntrada, limiteDeEnviosPorEmail, limiteDeSenha, limiteDeSenhaPorIp } from "@/lib/seguranca/limite";
import { emailLimpo } from "@/lib/seguranca/comum";
import { pedeTrocaDeSenha, URL_DA_TROCA_DE_SENHA } from "@/lib/auth/troca-de-senha";
import { limiteDoAuth } from "@/lib/auth/erros";

// Entrar: link mágico, e-mail e senha, "esqueci minha senha". Toda recusa que poderia revelar
// se o e-mail existe recebe a mesma resposta.
//
// O link precisa funcionar SÓ com o link: no plano grátis da Supabase o template do e-mail não
// pode ser editado, então o e-mail padrão traz só o link (em inglês) e nenhum código. O link é
// PKCE: o @supabase/ssr guarda o code_verifier num cookie deste navegador e o e-mail volta para
// /auth/callback?code=…&voltar=…, que troca o código pela sessão. O código de 6 dígitos é
// opcional (aparece quando o projeto tem SMTP próprio ou plano Pro com o template em pt-BR).

function paraEntrar(params: Record<string, string>): never {
  const q = new URLSearchParams(Object.fromEntries(Object.entries(params).filter(([, v]) => v !== "")));
  redirect(`/entrar?${q.toString()}`);
}

function segundos(ms: number): string {
  return String(Math.max(1, Math.ceil(ms / 1000)));
}

/** O link do e-mail volta para o callback PKCE, que troca o ?code= pela sessão e segue para `voltar`. */
function destinoDoLink(site: string, voltar: string): string {
  return `${site}/auth/callback?voltar=${encodeURIComponent(voltar)}`;
}

/** Link mágico: manda o link (e, se o template tiver, o código) para quem já tem conta. */
export async function pedirLink(formData: FormData) {
  const email = emailLimpo(formData.get("email"));
  const proximo = caminhoSeguro(String(formData.get("proximo") ?? ""));
  if (!email) paraEntrar({ erro: "email" });

  const intervalo = intervaloPorEmail.consultar(email);
  if (!intervalo.ok) paraEntrar({ enviado: "1", repetido: "1", reenvio: segundos(intervalo.retomaEmMs), email, proximo });

  const cabecalhos = await headers();
  const porIp = limiteDeEntrada.permitir(ipDoPedido(cabecalhos));
  if (!porIp.ok) paraEntrar({ erro: "limite", espera: segundos(porIp.retomaEmMs), email, proximo });
  const porEmail = limiteDeEnviosPorEmail.consultar(email);
  if (!porEmail.ok) paraEntrar({ erro: "limite", espera: segundos(porEmail.retomaEmMs), email, proximo });

  const supabase = await criarClienteServidor();
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: destinoDoLink(urlDoSite(cabecalhos), proximo) } });

  const limite = limiteDoAuth(error);
  if (limite?.tipo === "intervalo") paraEntrar({ enviado: "1", repetido: "1", reenvio: segundos((limite.segundos ?? 60) * 1000), email, proximo });
  if (limite) paraEntrar({ erro: "limite", email, proximo });
  if (error && !/signups? not allowed|user not found/i.test(error.message)) console.error("[entrar] signInWithOtp:", error.message);
  intervaloPorEmail.permitir(email);
  limiteDeEnviosPorEmail.permitir(email);
  paraEntrar({ enviado: "1", reenvio: "60", email, proximo });
}

/** Código de 6 dígitos do e-mail, quando o e-mail mostrar um (opcional; o link basta). */
export async function confirmarCodigo(formData: FormData) {
  const email = emailLimpo(formData.get("email"));
  const token = String(formData.get("token") ?? "").replace(/\D/g, "");
  const proximo = caminhoSeguro(String(formData.get("proximo") ?? ""));
  const recuperacao = formData.get("tipo") === "recovery";
  const volta: Record<string, string> = recuperacao ? { modo: "esqueci", enviado: "1", email: email ?? "" } : { enviado: "1", email: email ?? "", proximo };
  if (!email) paraEntrar({ erro: "email", ...(recuperacao ? { modo: "esqueci" } : {}) });
  if (token.length !== 6) paraEntrar({ ...volta, erro: "codigo" });
  const porEmail = limiteDeCodigo.permitir(email);
  if (!porEmail.ok) paraEntrar({ ...volta, erro: "limite", espera: segundos(porEmail.retomaEmMs) });
  const porIp = limiteDeCodigoPorIp.permitir(ipDoPedido(await headers()));
  if (!porIp.ok) paraEntrar({ ...volta, erro: "limite", espera: segundos(porIp.retomaEmMs) });

  const supabase = await criarClienteServidor();
  const { error } = await supabase.auth.verifyOtp({ email, token, type: recuperacao ? "recovery" : "email" });
  if (error) {
    if (limiteDoAuth(error)) paraEntrar({ ...volta, erro: "limite" });
    paraEntrar({ ...volta, erro: "codigo" });
  }
  redirect(recuperacao ? "/configuracoes/conta?redefinir=1" : proximo);
}

/** E-mail e senha. Qualquer recusa é a mesma mensagem. */
export async function entrarComSenha(formData: FormData) {
  const email = emailLimpo(formData.get("email"));
  const senha = String(formData.get("senha") ?? "");
  const proximo = caminhoSeguro(String(formData.get("proximo") ?? ""));
  if (!email) paraEntrar({ modo: "senha", erro: "email", proximo });
  if (!senha) paraEntrar({ modo: "senha", erro: "credenciais", email, proximo });

  const ip = ipDoPedido(await headers());
  const porIp = limiteDeSenhaPorIp.permitir(ip);
  const porEmail = porIp.ok ? limiteDeSenha.permitir(`email:${email}`) : porIp;
  if (!porEmail.ok) paraEntrar({ modo: "senha", erro: "limite", espera: segundos(porEmail.retomaEmMs), email, proximo });

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: senha });
  if (error) {
    if (limiteDoAuth(error)) paraEntrar({ modo: "senha", erro: "limite", email, proximo });
    paraEntrar({ modo: "senha", erro: "credenciais", email, proximo });
  }
  // Senha temporária (Administração ou publicação): direto para criar a própria, sem passar pelo Início
  redirect(pedeTrocaDeSenha(data.user) ? URL_DA_TROCA_DE_SENHA : proximo);
}

/** Esqueci minha senha: manda o e-mail de redefinição (o link basta). A resposta é sempre a mesma. */
export async function pedirRedefinicao(formData: FormData) {
  const email = emailLimpo(formData.get("email"));
  if (!email) paraEntrar({ modo: "esqueci", erro: "email" });

  const intervalo = intervaloPorEmail.consultar(email);
  if (!intervalo.ok) paraEntrar({ modo: "esqueci", enviado: "1", repetido: "1", reenvio: segundos(intervalo.retomaEmMs), email });
  const cabecalhos = await headers();
  const porIp = limiteDeEntrada.permitir(`redefinir:${ipDoPedido(cabecalhos)}`);
  if (!porIp.ok) paraEntrar({ modo: "esqueci", erro: "limite", espera: segundos(porIp.retomaEmMs), email });
  const porEmail = limiteDeEnviosPorEmail.consultar(email);
  if (!porEmail.ok) paraEntrar({ modo: "esqueci", erro: "limite", espera: segundos(porEmail.retomaEmMs), email });

  const supabase = await criarClienteServidor();
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: destinoDoLink(urlDoSite(cabecalhos), "/configuracoes/conta?redefinir=1") });
  const limite = limiteDoAuth(error);
  if (limite?.tipo === "intervalo") paraEntrar({ modo: "esqueci", enviado: "1", repetido: "1", reenvio: segundos((limite.segundos ?? 60) * 1000), email });
  if (limite) paraEntrar({ modo: "esqueci", erro: "limite", email });
  if (error && !/user not found|signups? not allowed/i.test(error.message)) console.error("[entrar] resetPasswordForEmail:", error.message);
  intervaloPorEmail.permitir(email);
  limiteDeEnviosPorEmail.permitir(email);
  paraEntrar({ modo: "esqueci", enviado: "1", reenvio: "60", email });
}
