"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { exigirAdmin } from "@/lib/auth/sessao";
import { motivoDoCadastro } from "@/lib/auth/erros";
import { gerarSenhaTemporaria } from "@/lib/admin/senha";
import { catalogoDePermissoes, linhaParaGravar } from "@/lib/admin/permissoes";
import { cabecalhoDoEmail } from "@/lib/email/marca";
import { emailHabilitado, enviarEmail, escaparHtml } from "@/lib/email/resend";
import { lerConfig } from "@/lib/recria/config";
import { emailLimpo, sha256Hex, tokenAleatorio } from "@/lib/seguranca/comum";
import { urlDoSite } from "@/lib/seguranca/site";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { temChaveSecreta } from "@/lib/supabase/env";
import { criarClienteServidor } from "@/lib/supabase/server";
import { modulosHabilitados } from "@/modulos/registro";

// Server Actions da Administração: criar usuário com e-mail e senha, convites por link, papel,
// acesso, redefinir senha, editar dados e permissões por pessoa. Toda escrita passa pela RLS
// (policies *_admin da 0001 e da 0009) ou pelas RPCs que conferem fn_eh_admin; a chave secreta só
// toca o Auth (createUser, updateUserById), nunca as tabelas.

export type Resultado = { ok: true; mensagem?: string } | { ok: false; erro: string };
export type ResultadoDoConvite = { ok: true; link: string; enviado: boolean; email: string } | { ok: false; erro: string } | null;
export type ResultadoDaCriacao = { ok: true; nome: string; email: string; senha: string; papel: "admin" | "membro"; enviado: boolean } | { ok: false; erro: string } | null;
export type ResultadoDaSenha = { ok: true; email: string; senha: string; enviado: boolean } | { ok: false; erro: string };

const UUID = z.string().uuid();
const SEM_CHAVE = "Falta a chave secreta do Supabase no servidor (SUPABASE_SECRET_KEY). Enquanto isso, convide por link.";

function erroDoBanco(e: { code?: string; message?: string } | null, padrao: string): string {
  if (!e) return padrao;
  if (e.code === "42501") return "Só quem administra pode fazer isso.";
  if (e.code === "P0001" && e.message) return e.message.charAt(0).toUpperCase() + e.message.slice(1) + ".";
  if (e.code === "P0002") return "Não encontrei essa pessoa na equipe.";
  if (e.code === "23514") return "Algum campo está fora do permitido.";
  console.error("[admin]", e.code, e.message);
  return padrao;
}

function papelDe(valor: unknown): "admin" | "membro" {
  return valor === "admin" ? "admin" : "membro";
}

async function linkDeEntrada(email: string): Promise<string> {
  return `${urlDoSite(await headers())}/entrar?modo=senha&email=${encodeURIComponent(email)}`;
}

/** O e-mail de acesso (quando a Resend está ligada): e-mail, senha temporária e o link de entrar. */
async function enviarAcesso(destino: { nome: string; email: string; senha: string }, quem: string, assunto: "novo" | "redefinida"): Promise<boolean> {
  if (!emailHabilitado()) return false;
  const sistema = lerConfig().nome;
  const link = await linkDeEntrada(destino.email);
  const r = await enviarEmail({
    para: destino.email,
    assunto: assunto === "novo" ? `Seu acesso a ${sistema}` : `Sua senha em ${sistema} foi redefinida`,
    html:
      `${cabecalhoDoEmail()}<p>Olá, ${escaparHtml(destino.nome)},</p>` +
      (assunto === "novo"
        ? `<p>${escaparHtml(quem)} criou seu acesso a <strong>${escaparHtml(sistema)}</strong>.</p>`
        : `<p>${escaparHtml(quem)} redefiniu sua senha em <strong>${escaparHtml(sistema)}</strong>.</p>`) +
      `<p>E-mail: <strong>${escaparHtml(destino.email)}</strong><br>Senha temporária: <strong>${escaparHtml(destino.senha)}</strong></p>` +
      `<p><a href="${escaparHtml(link)}">Entrar agora</a></p><p>No primeiro acesso você cria a sua própria senha.</p>`,
  });
  return r.ok;
}

/**
 * Cria o acesso com e-mail e senha: um convite (a única porta do banco, 0008) e o usuário do Auth já
 * confirmado, com app_metadata.convite_id; o gatilho cria a linha em `usuario` com o papel. A senha
 * é temporária (a pessoa troca no primeiro acesso) e só aparece uma vez na tela.
 */
export async function criarUsuario(_anterior: ResultadoDaCriacao, formData: FormData): Promise<ResultadoDaCriacao> {
  const admin = await exigirAdmin();
  const nome = String(formData.get("nome") ?? "").trim().slice(0, 80);
  const email = emailLimpo(formData.get("email"));
  const papel = papelDe(formData.get("papel"));
  if (nome.length < 2) return { ok: false, erro: "Diga o nome da pessoa (2 letras ou mais)." };
  if (!email) return { ok: false, erro: "Digite um e-mail válido." };
  if (!temChaveSecreta()) return { ok: false, erro: SEM_CHAVE };

  const supabase = await criarClienteServidor();
  const { data: jaNaEquipe } = await supabase.from("usuario").select("id").eq("email", email).maybeSingle();
  if (jaNaEquipe) return { ok: false, erro: "Essa pessoa já está na equipe." };
  await supabase.from("convite").update({ cancelado_em: new Date().toISOString() }).eq("email", email).is("aceito_em", null).is("cancelado_em", null);
  const { data: convite, error: erroConvite } = await supabase.from("convite").insert({ email, papel, token_hash: sha256Hex(tokenAleatorio()) }).select("id").single();
  if (erroConvite || !convite) return { ok: false, erro: erroDoBanco(erroConvite, "Não deu para preparar o acesso.") };

  const senha = gerarSenhaTemporaria(undefined, email);
  const auth = criarClienteAdmin();
  const { data, error } = await auth.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome }, app_metadata: { convite_id: convite.id } });
  if (error || !data.user) {
    await supabase.from("convite").update({ cancelado_em: new Date().toISOString() }).eq("id", convite.id);
    const motivo = motivoDoCadastro(error);
    if (motivo === "ja_cadastrado") return { ok: false, erro: "Já existe uma conta com este e-mail." };
    if (motivo === "limite") return { ok: false, erro: "Muitas tentativas. Aguarde alguns minutos e tente de novo." };
    console.error("[admin] createUser:", error?.code, error?.message);
    return { ok: false, erro: "Não foi possível criar o acesso agora. Tente de novo em instantes." };
  }
  const { error: erroMarca } = await supabase.rpc("marcar_senha_temporaria", { p_usuario_id: data.user.id, p_valor: true, p_criado_por: true });
  if (erroMarca) console.error("[admin] marcar_senha_temporaria:", erroMarca.code, erroMarca.message);

  const enviado = await enviarAcesso({ nome, email, senha }, admin.nome, "novo");
  revalidatePath("/admin", "layout");
  return { ok: true, nome, email, senha, papel, enviado };
}

/** Senha nova, temporária, para outra pessoa da empresa (mostrada uma vez; a pessoa troca ao entrar). */
export async function redefinirSenhaDe(usuarioId: string): Promise<ResultadoDaSenha> {
  const admin = await exigirAdmin();
  if (!UUID.safeParse(usuarioId).success) return { ok: false, erro: "Pessoa inválida." };
  if (usuarioId === admin.id) return { ok: false, erro: "A sua senha você troca em Minha conta." };
  if (!temChaveSecreta()) return { ok: false, erro: SEM_CHAVE };
  const supabase = await criarClienteServidor();
  const { data: pessoa } = await supabase.from("usuario").select("id, nome, email, ativo").eq("id", usuarioId).maybeSingle();
  if (!pessoa) return { ok: false, erro: "Não encontrei essa pessoa na equipe." };
  if (!pessoa.ativo) return { ok: false, erro: "Reative o acesso antes de redefinir a senha." };

  const senha = gerarSenhaTemporaria(undefined, pessoa.email);
  const auth = criarClienteAdmin();
  const { error } = await auth.auth.admin.updateUserById(usuarioId, { password: senha });
  if (error) {
    console.error("[admin] updateUserById(senha):", error.code, error.message);
    return { ok: false, erro: "Não deu para redefinir a senha agora." };
  }
  const { error: erroMarca } = await supabase.rpc("marcar_senha_temporaria", { p_usuario_id: usuarioId, p_valor: true });
  if (erroMarca) console.error("[admin] marcar_senha_temporaria:", erroMarca.code, erroMarca.message);
  const enviado = await enviarAcesso({ nome: pessoa.nome, email: pessoa.email, senha }, admin.nome, "redefinida");
  revalidatePath("/admin/usuarios");
  return { ok: true, email: pessoa.email, senha, enviado };
}

/** Nome (RPC editar_usuario) e e-mail (Auth; o gatilho da 0001 sincroniza `usuario.email`). */
export async function editarUsuario(usuarioId: string, formData: FormData): Promise<Resultado> {
  await exigirAdmin();
  if (!UUID.safeParse(usuarioId).success) return { ok: false, erro: "Pessoa inválida." };
  const nome = String(formData.get("nome") ?? "").trim().slice(0, 80);
  const email = emailLimpo(formData.get("email"));
  if (nome.length < 2) return { ok: false, erro: "Use pelo menos 2 letras no nome." };
  if (!email) return { ok: false, erro: "Digite um e-mail válido." };
  const supabase = await criarClienteServidor();
  const { data: pessoa } = await supabase.from("usuario").select("id, nome, email").eq("id", usuarioId).maybeSingle();
  if (!pessoa) return { ok: false, erro: "Não encontrei essa pessoa na equipe." };

  if (nome !== pessoa.nome) {
    const { error } = await supabase.rpc("editar_usuario", { p_usuario_id: usuarioId, p_nome: nome });
    if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para salvar o nome.") };
  }
  if (email !== pessoa.email.toLowerCase()) {
    if (!temChaveSecreta()) return { ok: false, erro: SEM_CHAVE };
    const { data: outra } = await supabase.from("usuario").select("id").eq("email", email).maybeSingle();
    if (outra) return { ok: false, erro: "Já existe alguém com esse e-mail na equipe." };
    const auth = criarClienteAdmin();
    const { error } = await auth.auth.admin.updateUserById(usuarioId, { email, email_confirm: true });
    if (error) {
      console.error("[admin] updateUserById(email):", error.code, error.message);
      return { ok: false, erro: /already|registered|exists/i.test(error.message) ? "Já existe uma conta com esse e-mail." : "Não deu para trocar o e-mail agora." };
    }
  }
  revalidatePath("/admin", "layout");
  return { ok: true, mensagem: "Dados salvos." };
}

/**
 * Permissão por pessoa (só membro; admin tem tudo). Só a diferença do padrão vira linha em
 * `permissao_usuario`: igual ao padrão, a linha é apagada.
 */
export async function definirPermissao(usuarioId: string, permissao: string, concedida: boolean): Promise<Resultado> {
  await exigirAdmin();
  if (!UUID.safeParse(usuarioId).success) return { ok: false, erro: "Pessoa inválida." };
  const catalogo = catalogoDePermissoes(modulosHabilitados());
  const item = catalogo.find((p) => p.permissao === permissao);
  if (!item) return { ok: false, erro: "Essa permissão não existe neste sistema." };
  const supabase = await criarClienteServidor();
  const { data: pessoa } = await supabase.from("usuario").select("id, papel").eq("id", usuarioId).maybeSingle();
  if (!pessoa) return { ok: false, erro: "Não encontrei essa pessoa na equipe." };
  if (pessoa.papel === "admin") return { ok: false, erro: "Admin já tem todas as permissões." };

  const valor = linhaParaGravar(catalogo, permissao, concedida);
  const r =
    valor === null
      ? await supabase.from("permissao_usuario").delete().eq("usuario_id", usuarioId).eq("permissao", permissao)
      : await supabase.from("permissao_usuario").upsert({ usuario_id: usuarioId, permissao, concedida: valor }, { onConflict: "usuario_id,permissao" });
  if (r.error) return { ok: false, erro: erroDoBanco(r.error, "Não deu para salvar a permissão.") };
  revalidatePath("/admin/permissoes");
  return { ok: true, mensagem: concedida === item.padraoDoMembro ? `${item.rotulo}: de volta ao padrão.` : concedida ? `${item.rotulo}: liberada.` : `${item.rotulo}: retirada.` };
}

/** Convida alguém por e-mail: grava o sha256 do token e devolve o link (e manda por e-mail se a Resend estiver ligada). */
export async function convidar(_anterior: ResultadoDoConvite, formData: FormData): Promise<ResultadoDoConvite> {
  const admin = await exigirAdmin();
  const email = emailLimpo(formData.get("email"));
  const papel = papelDe(formData.get("papel"));
  if (!email) return { ok: false, erro: "Digite um e-mail válido." };
  const supabase = await criarClienteServidor();
  const { data: jaNaEquipe } = await supabase.from("usuario").select("id").eq("email", email).maybeSingle();
  if (jaNaEquipe) return { ok: false, erro: "Essa pessoa já está na equipe." };
  // Um convite aberto por e-mail: o novo substitui o anterior
  await supabase.from("convite").update({ cancelado_em: new Date().toISOString() }).eq("email", email).is("aceito_em", null).is("cancelado_em", null);
  const token = tokenAleatorio();
  const { error } = await supabase.from("convite").insert({ email, papel, token_hash: sha256Hex(token) });
  if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para criar o convite.") };

  const link = `${urlDoSite(await headers())}/convite/${token}`;
  let enviado = false;
  if (emailHabilitado()) {
    const sistema = lerConfig().nome;
    const r = await enviarEmail({
      para: email,
      assunto: `${admin.nome} convidou você para ${sistema}`,
      html: `${cabecalhoDoEmail()}<p>Olá,</p><p>${escaparHtml(admin.nome)} convidou você para a equipe de <strong>${escaparHtml(sistema)}</strong>.</p><p><a href="${escaparHtml(link)}">Aceitar o convite</a></p><p>O link vale por 7 dias e só uma vez.</p>`,
      responderPara: admin.email,
    });
    enviado = r.ok;
  }
  revalidatePath("/admin/usuarios");
  return { ok: true, link, enviado, email };
}

export async function cancelarConvite(conviteId: string): Promise<Resultado> {
  await exigirAdmin();
  if (!UUID.safeParse(conviteId).success) return { ok: false, erro: "Convite inválido." };
  const supabase = await criarClienteServidor();
  const { error, count } = await supabase.from("convite").update({ cancelado_em: new Date().toISOString() }, { count: "exact" }).eq("id", conviteId).is("aceito_em", null);
  if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para cancelar.") };
  if (count === 0) return { ok: false, erro: "Este convite já foi usado ou não existe." };
  revalidatePath("/admin/usuarios");
  return { ok: true, mensagem: "Convite cancelado." };
}

export async function mudarPapelDe(usuarioId: string, papel: "admin" | "membro"): Promise<Resultado> {
  await exigirAdmin();
  if (!UUID.safeParse(usuarioId).success || !["admin", "membro"].includes(papel)) return { ok: false, erro: "Dados inválidos." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.rpc("mudar_papel", { p_usuario_id: usuarioId, p_papel: papel });
  if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para mudar o papel.") };
  revalidatePath("/admin", "layout");
  return { ok: true, mensagem: papel === "admin" ? "Agora é admin." : "Agora é membro." };
}

export async function ativarUsuarioDe(usuarioId: string, ativo: boolean): Promise<Resultado> {
  await exigirAdmin();
  if (!UUID.safeParse(usuarioId).success) return { ok: false, erro: "Pessoa inválida." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.rpc("ativar_usuario", { p_usuario_id: usuarioId, p_ativo: ativo });
  if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para mudar o acesso.") };
  revalidatePath("/admin", "layout");
  return { ok: true, mensagem: ativo ? "Acesso reativado." : "Acesso desativado. A pessoa sai na próxima página que abrir." };
}
