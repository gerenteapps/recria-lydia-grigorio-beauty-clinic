import type { Metadata } from "next";
import { ConvidarPessoa } from "@/components/admin/ConvidarPessoa";
import { CriarUsuario } from "@/components/admin/CriarUsuario";
import { ListaDeUsuarios } from "@/components/admin/ListaDeUsuarios";
import { Secao } from "@/components/configuracoes/Secao";
import { AbasDaAdministracao } from "@/components/layout/AbasDoModulo";
import { Cabecalho } from "@/components/layout/Cabecalho";
import { exigirAdmin } from "@/lib/auth/sessao";
import { emailHabilitado } from "@/lib/email/resend";
import { temChaveSecreta } from "@/lib/supabase/env";
import { criarClienteServidor } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Usuários" };

type Pessoa = { id: string; nome: string; email: string; papel: "admin" | "membro"; ativo: boolean; senha_temporaria: boolean; ultimo_login_em: string | null; criado_em: string };
type Convite = { id: string; email: string; papel: "admin" | "membro"; expira_em: string; criado_em: string };

// Administração › Usuários (admin): criar o acesso com e-mail e senha temporária, quem tem acesso
// (papel, desativar, redefinir senha, editar) e os convites por link. Todo mundo entra por um
// convite, mesmo quem é criado aqui (o banco recusa conta sem convite válido: 0008).
export default async function PaginaDeUsuarios() {
  const admin = await exigirAdmin();
  const supabase = await criarClienteServidor();
  const [{ data: pessoas }, { data: convites }] = await Promise.all([
    supabase.from("usuario").select("id, nome, email, papel, ativo, senha_temporaria, ultimo_login_em, criado_em").order("ativo", { ascending: false }).order("nome"),
    supabase.from("convite").select("id, email, papel, expira_em, criado_em").is("aceito_em", null).is("cancelado_em", null).gt("expira_em", new Date().toISOString()).order("criado_em", { ascending: false }),
  ]);
  const lista = (pessoas ?? []) as Pessoa[];
  const abertos = (convites ?? []) as Convite[];
  const ativos = lista.filter((p) => p.ativo);
  const emailLigado = emailHabilitado();

  return (
    <div className="space-y-6">
      <Cabecalho
        modulo="Administração"
        abas={<AbasDaAdministracao />}
        titulo="Usuários"
        subtitulo="Crie o acesso com e-mail e senha, ou mande um convite por link. Admin administra; membro usa os módulos."
        contadores={[
          { rotulo: "Com acesso", valor: ativos.length },
          { rotulo: "Admins", valor: ativos.filter((p) => p.papel === "admin").length },
          { rotulo: "Convites abertos", valor: abertos.length },
        ]}
      />

      <Secao id="criar" titulo="Criar usuário" texto={emailLigado ? "A pessoa recebe por e-mail o acesso com uma senha temporária e troca a senha no primeiro acesso. A senha também aparece aqui, uma vez." : "A senha temporária aparece aqui, uma vez: mande por WhatsApp ou e-mail. A pessoa troca a senha no primeiro acesso."}>
        <CriarUsuario temChave={temChaveSecreta()} />
      </Secao>

      <Secao id="pessoas" titulo="Quem tem acesso">
        <ListaDeUsuarios pessoas={lista} usuarioId={admin.id} agoraIso={new Date().toISOString()} />
      </Secao>

      <Secao id="convidar" titulo="Convidar por link" texto={emailLigado ? "O convite vai por e-mail e também fica num link para copiar. A pessoa cria a própria senha. Vale por 7 dias." : "Gere o link e mande pelo WhatsApp ou e-mail. A pessoa cria a própria senha. Vale por 7 dias e só uma vez."}>
        <ConvidarPessoa convites={abertos} />
      </Secao>
    </div>
  );
}
