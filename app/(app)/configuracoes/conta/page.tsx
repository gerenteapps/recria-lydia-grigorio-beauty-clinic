import type { Metadata } from "next";
import { AbasDeConfiguracoes } from "@/components/layout/AbasDoModulo";
import { Cabecalho } from "@/components/layout/Cabecalho";
import { FormularioSimples } from "@/components/configuracoes/FormularioSimples";
import { Secao } from "@/components/configuracoes/Secao";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { exigirUsuario } from "@/lib/auth/sessao";
import { definirSenha, salvarMeuNome } from "../acoes";

export const metadata: Metadata = { title: "Minha conta" };

// Configurações › Minha conta (todos): nome, e-mail e senha. O link de "Esqueci minha senha"
// abre a sessão e cai aqui com ?redefinir=1. Quem entrou com a senha temporária (criada pela
// Administração ou pela publicação) cai aqui com &primeiro=1 e só segue depois de criar a sua.
export default async function PaginaConta({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [usuario, sp] = await Promise.all([exigirUsuario(), searchParams]);
  const primeiro = usuario.senha_temporaria || sp.primeiro === "1";
  const redefinir = primeiro || sp.redefinir === "1";
  return (
    <div className="space-y-6">
      <Cabecalho modulo="Configurações" abas={primeiro ? undefined : <AbasDeConfiguracoes />} titulo="Minha conta" subtitulo={usuario.papel === "admin" ? "Você administra este sistema." : "Você é membro da equipe."} />

      {primeiro ? (
        <p role="status" className="rounded-cartao border border-primary/40 bg-primary/10 px-3 py-2 text-sm" data-testid="aviso-senha-temporaria">
          Você entrou com uma senha temporária. Crie a sua senha para continuar: é rápido, e só você vai saber.
        </p>
      ) : (
        redefinir && (
          <p role="status" className="rounded-cartao border border-primary/40 bg-primary/10 px-3 py-2 text-sm">
            Pronto, você entrou pelo link. Agora crie a nova senha logo abaixo.
          </p>
        )
      )}

      <Secao id="senha" titulo={primeiro ? "Crie sua senha" : redefinir ? "Crie sua nova senha" : "Senha"} texto={primeiro ? "Pelo menos 8 caracteres, diferente da temporária." : "Com senha você entra sem esperar o e-mail. O link de acesso continua valendo."}>
        <FormularioSimples acao={definirSenha} rotulo={primeiro ? "Criar senha e continuar" : "Salvar senha"} className="max-w-md" limparAoSalvar irParaAoSalvar={primeiro ? "/" : undefined}>
          <input type="text" name="usuario" autoComplete="username" value={usuario.email} readOnly hidden />
          <div className="space-y-1.5">
            <Label htmlFor="senha-nova">Nova senha</Label>
            <Input id="senha-nova" name="senha" type="password" autoComplete="new-password" required minLength={8} autoFocus={redefinir} className="h-11" />
            <p className="text-xs text-muted-foreground">Pelo menos 8 caracteres.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="senha-confirmacao">Repita a senha</Label>
            <Input id="senha-confirmacao" name="confirmacao" type="password" autoComplete="new-password" required minLength={8} className="h-11" />
          </div>
        </FormularioSimples>
      </Secao>

      <Secao id="perfil" titulo="Seus dados">
        <FormularioSimples acao={salvarMeuNome} className="max-w-md">
          <div className="space-y-1.5">
            <Label htmlFor="conta-nome">Nome</Label>
            <Input id="conta-nome" name="nome" defaultValue={usuario.nome} required minLength={2} maxLength={80} autoComplete="name" className="h-11" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="conta-email">E-mail</Label>
            <Input id="conta-email" value={usuario.email} readOnly disabled className="h-11" />
            <p className="text-xs text-muted-foreground">Para trocar o e-mail, peça a quem administra um convite no novo endereço.</p>
          </div>
        </FormularioSimples>
      </Secao>
    </div>
  );
}
