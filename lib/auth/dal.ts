import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Papel } from "@/lib/recria/tipos";

// Camada de acesso da sessão: quem está logado e a linha dele em `usuario`. Toda leitura
// passa pela RLS (a pessoa sempre lê a própria linha pela policy usuario_ler_proprio).

export interface Usuario {
  id: string;
  empresa_id: string;
  nome: string;
  email: string;
  avatar_url: string | null;
  papel: Papel;
  ativo: boolean;
  /** Entrou com a senha dada pela Administração ou pela publicação: tem de trocar antes de seguir. */
  senha_temporaria: boolean;
  /** Permissões por pessoa (Administração › Permissões), só para membro: `permissao → concedida`. */
  permissoes?: Record<string, boolean>;
}

export interface Empresa {
  id: string;
  nome: string;
  slug: string;
  dono_id: string | null;
  logo_url: string | null;
}

const COLUNAS_USUARIO = "id, empresa_id, nome, email, avatar_url, papel, ativo, senha_temporaria";

/** O JWT da sessão: getClaims valida localmente (o proxy já renovou a sessão). Um por requisição. */
const claimsDaSessao = cache(async () => {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.auth.getClaims();
  return data?.claims ?? null;
});

/**
 * O id do usuário logado, só do JWT (nenhuma ida ao banco): as páginas começam as próprias consultas
 * junto com o exigirUsuario(), em vez de esperar a linha de `usuario` (11/12/2026). A RLS limita à empresa.
 */
export async function idDoUsuario(): Promise<string | null> {
  const claims = await claimsDaSessao();
  return typeof claims?.sub === "string" ? claims.sub : null;
}

type LinhaDaSessao = Usuario & { permissao_usuario?: { permissao: string; concedida: boolean }[] | null };

/** Sessão + linha de `usuario`. Null sem sessão. `sem_cadastro` quando há sessão e não há linha. */
export const sessaoAtual = cache(async (): Promise<{ usuario: Usuario | null; sem_cadastro: boolean }> => {
  const sub = await idDoUsuario();
  if (!sub) return { usuario: null, sem_cadastro: false };
  const supabase = await criarClienteServidor();
  // as concessões por pessoa vêm na mesma ida (antes era uma segunda, só para o membro)
  const { data } = await supabase
    .from("usuario")
    .select(`${COLUNAS_USUARIO}, permissao_usuario!permissao_usuario_usuario_id_fkey(permissao, concedida)`)
    .eq("id", sub)
    .maybeSingle();
  if (!data) return { usuario: null, sem_cadastro: true };
  const { permissao_usuario: linhas, ...linha } = data as unknown as LinhaDaSessao;
  const usuario = linha as Usuario;
  // Admin tem tudo; só o membro carrega as concessões por pessoa (a RLS devolve só as dele)
  if (usuario.papel === "membro") usuario.permissoes = Object.fromEntries((linhas ?? []).map((l) => [l.permissao, l.concedida]));
  return { usuario, sem_cadastro: false };
});

/** Usuário logado e ativo, ou null. */
export async function usuarioAtual(): Promise<Usuario | null> {
  const { usuario } = await sessaoAtual();
  return usuario && usuario.ativo ? usuario : null;
}

/**
 * Para layouts e ações da área logada. Sem sessão → /entrar. Sessão sem linha (o gatilho recusou
 * ou a conta foi apagada) ou conta desativada → sai e explica, para não entrar em loop com o proxy.
 * A troca obrigatória da senha temporária não é decidida aqui: o proxy redireciona pela marca do
 * JWT (lib/auth/troca-de-senha.ts); um redirect() de layout numa navegação do cliente vira laço.
 */
export async function exigirUsuario(): Promise<Usuario> {
  const { usuario, sem_cadastro } = await sessaoAtual();
  if (!usuario) redirect(sem_cadastro ? "/auth/sair?motivo=sem_cadastro" : "/entrar");
  if (!usuario.ativo) redirect("/auth/sair?motivo=desativado");
  return usuario;
}

/** Admin da empresa; membro vai para o Início. A RLS confere de novo em cada consulta (fn_eh_admin). */
export async function exigirAdmin(): Promise<Usuario> {
  const usuario = await exigirUsuario();
  if (usuario.papel !== "admin") redirect("/");
  return usuario;
}

/** Para Route Handlers e ações que respondem 401/403 em vez de redirecionar. */
export async function usuarioOuNull(opcoes: { admin?: boolean } = {}): Promise<Usuario | null> {
  const usuario = await usuarioAtual();
  if (!usuario) return null;
  if (opcoes.admin && usuario.papel !== "admin") return null;
  return usuario;
}

/** A empresa do usuário logado (uma linha; a RLS garante). */
export const empresaAtual = cache(async (): Promise<Empresa | null> => {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("empresa").select("id, nome, slug, dono_id, logo_url").maybeSingle();
  return (data ?? null) as Empresa | null;
});

/** Equipe da empresa (para seletores de responsável), ativos primeiro. */
export const equipe = cache(async (): Promise<Usuario[]> => {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("usuario").select(COLUNAS_USUARIO).order("ativo", { ascending: false }).order("nome");
  return (data ?? []) as Usuario[];
});
