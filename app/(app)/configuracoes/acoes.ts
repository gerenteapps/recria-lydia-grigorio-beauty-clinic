"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin, exigirUsuario } from "@/lib/auth/sessao";
import { MENSAGEM_DO_PROBLEMA, validarSenha } from "@/lib/auth/senha";
import { criarClienteServidor } from "@/lib/supabase/server";

// Server Actions de Configurações (empresa e Minha conta). Toda escrita passa pela RLS. A equipe
// (convites, papel, acesso, senha de outra pessoa, permissões) fica em app/(app)/admin/acoes.ts.

export type Resultado = { ok: true; mensagem?: string } | { ok: false; erro: string };

function erroDoBanco(e: { code?: string; message?: string } | null, padrao: string): string {
  if (!e) return padrao;
  if (e.code === "42501") return "Só quem administra pode fazer isso.";
  if (e.code === "P0001" && e.message) return e.message.charAt(0).toUpperCase() + e.message.slice(1) + ".";
  if (e.code === "P0002") return "Não encontrei essa pessoa na equipe.";
  if (e.code === "23514") return "Algum campo está fora do permitido.";
  console.error("[configuracoes]", e.code, e.message);
  return padrao;
}

/** Nome da empresa (admin). */
export async function salvarEmpresa(formData: FormData): Promise<Resultado> {
  const admin = await exigirAdmin();
  const nome = String(formData.get("nome") ?? "").trim().slice(0, 80);
  if (!nome) return { ok: false, erro: "Dê um nome à empresa." };
  const supabase = await criarClienteServidor();
  const { error, count } = await supabase.from("empresa").update({ nome }, { count: "exact" }).eq("id", admin.empresa_id);
  if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para salvar.") };
  if (count === 0) return { ok: false, erro: "Só quem administra pode mudar o nome." };
  revalidatePath("/", "layout");
  return { ok: true, mensagem: "Nome da empresa salvo." };
}

/** Minha conta: o próprio nome (policy usuario_editar_proprio; só nome e avatar têm grant). */
export async function salvarMeuNome(formData: FormData): Promise<Resultado> {
  const usuario = await exigirUsuario();
  const nome = String(formData.get("nome") ?? "").trim().slice(0, 80);
  if (nome.length < 2) return { ok: false, erro: "Use pelo menos 2 letras." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("usuario").update({ nome }).eq("id", usuario.id);
  if (error) return { ok: false, erro: erroDoBanco(error, "Não deu para salvar.") };
  revalidatePath("/", "layout");
  return { ok: true, mensagem: "Nome salvo." };
}

/** Criar ou trocar a senha (inclusive depois do link de redefinição, que já abriu a sessão). */
export async function definirSenha(formData: FormData): Promise<Resultado> {
  const usuario = await exigirUsuario();
  const senha = String(formData.get("senha") ?? "");
  const confirmacao = String(formData.get("confirmacao") ?? "");
  const problema = validarSenha(senha, usuario.email);
  if (problema) return { ok: false, erro: MENSAGEM_DO_PROBLEMA[problema] };
  if (senha !== confirmacao) return { ok: false, erro: "As duas senhas não são iguais." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.auth.updateUser({ password: senha });
  if (error) {
    if (/same.*password|different from the old/i.test(error.message)) return { ok: false, erro: "Use uma senha diferente da atual." };
    if (/reauthenticat/i.test(error.message)) return { ok: false, erro: "Por segurança, entre de novo pelo link do e-mail e tente outra vez." };
    console.error("[conta] updateUser:", error.message);
    return { ok: false, erro: "Não deu para salvar a senha. Tente de novo." };
  }
  // Quem entrou com a senha temporária (da Administração ou da publicação) fica livre para seguir: a
  // marca sai do banco (e o gatilho da 0009 a tira do app_metadata) e a sessão é renovada, para o JWT
  // novo, sem a marca, liberar as outras telas no proxy.
  if (usuario.senha_temporaria) {
    const { error: erroMarca } = await supabase.rpc("limpar_minha_senha_temporaria");
    if (erroMarca) {
      console.error("[conta] limpar_minha_senha_temporaria:", erroMarca.code, erroMarca.message);
      return { ok: false, erro: "A senha foi salva, mas não consegui liberar o acesso. Tente de novo." };
    }
    const { error: erroSessao } = await supabase.auth.refreshSession();
    if (erroSessao) console.error("[conta] refreshSession:", erroSessao.message);
    revalidatePath("/", "layout");
    return { ok: true, mensagem: "Senha criada. Bem-vindo!" };
  }
  return { ok: true, mensagem: "Senha salva. Da próxima vez você pode entrar com ela." };
}
