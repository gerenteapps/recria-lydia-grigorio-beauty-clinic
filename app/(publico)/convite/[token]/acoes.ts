"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { criarClienteServidor } from "@/lib/supabase/server";
import { sha256Hex } from "@/lib/seguranca/comum";
import { ipDoPedido, limiteDeCadastro } from "@/lib/seguranca/limite";
import { MENSAGEM_DO_PROBLEMA, validarSenha } from "@/lib/auth/senha";
import { motivoDoCadastro } from "@/lib/auth/erros";

// Aceitar convite: o link traz o token; o banco guarda o sha256. Com o convite válido, criamos o
// usuário já confirmado (chave secreta) com app_metadata.convite_id e entramos com a senha. O
// gatilho fn_novo_usuario_auth (0008) só deixa entrar quem traz esse convite_id (o cadastro
// público não consegue gravar app_metadata), confere e-mail, prazo e uso, e põe a pessoa na
// empresa com o papel do convite. Esta é a única porta de entrada do sistema.

export type EstadoDoConvite = { erro?: string } | null;

export interface ConviteAberto {
  id: string;
  email: string;
  papel: "admin" | "membro";
  empresa: string;
}

/** Lê o convite pendente do token (ou null). Usa a chave secreta: anon não lê convite. */
export async function convitePorToken(token: string): Promise<ConviteAberto | null> {
  if (!/^[A-Za-z0-9_-]{20,128}$/.test(token)) return null;
  try {
    const admin = criarClienteAdmin();
    const { data } = await admin
      .from("convite")
      .select("id, email, papel, expira_em, aceito_em, cancelado_em, empresa:empresa_id(nome)")
      .eq("token_hash", sha256Hex(token))
      .maybeSingle();
    if (!data || data.aceito_em || data.cancelado_em || new Date(data.expira_em).getTime() < Date.now()) return null;
    const empresa = (Array.isArray(data.empresa) ? data.empresa[0] : data.empresa) as { nome: string } | null;
    return { id: data.id, email: data.email, papel: data.papel, empresa: empresa?.nome ?? "a empresa" };
  } catch (e) {
    console.error("[convite] leitura:", e instanceof Error ? e.message : e);
    return null;
  }
}

export async function aceitarConvite(_anterior: EstadoDoConvite, formData: FormData): Promise<EstadoDoConvite> {
  const token = String(formData.get("token") ?? "");
  const nome = String(formData.get("nome") ?? "").trim().slice(0, 80);
  const senha = String(formData.get("senha") ?? "");
  const convite = await convitePorToken(token);
  if (!convite) return { erro: "Este convite não vale mais. Peça um novo a quem administra." };
  if (nome.length < 2) return { erro: "Diga como quer ser chamado (2 letras ou mais)." };
  const problema = validarSenha(senha, convite.email);
  if (problema) return { erro: MENSAGEM_DO_PROBLEMA[problema] };
  const limite = limiteDeCadastro.permitir(ipDoPedido(await headers()));
  if (!limite.ok) return { erro: "Muitas tentativas. Aguarde alguns minutos e tente de novo." };

  const admin = criarClienteAdmin();
  const { error } = await admin.auth.admin.createUser({
    email: convite.email,
    password: senha,
    email_confirm: true,
    user_metadata: { nome },
    app_metadata: { convite_id: convite.id },
  });
  if (error) {
    const motivo = motivoDoCadastro(error);
    if (motivo === "ja_cadastrado") return { erro: "Já existe uma conta com este e-mail. Entre pela tela de login." };
    // O gatilho recusou: o convite venceu, foi cancelado ou usado entre abrir a página e enviar
    if (motivo === "so_convite") return { erro: "Este convite não vale mais. Peça um novo a quem administra." };
    if (motivo === "limite") return { erro: "Muitas tentativas. Aguarde alguns minutos e tente de novo." };
    console.error("[convite] createUser:", error.code, error.message);
    return { erro: "Não foi possível criar a conta agora. Tente de novo em instantes." };
  }
  const supabase = await criarClienteServidor();
  const { error: erroLogin } = await supabase.auth.signInWithPassword({ email: convite.email, password: senha });
  if (erroLogin) redirect(`/entrar?modo=senha&email=${encodeURIComponent(convite.email)}`);
  redirect("/");
}
