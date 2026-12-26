"use client";

import { useActionState } from "react";
import { BotaoEnviar } from "@/components/layout/BotaoEnviar";
import { CLASSE_CAMPO } from "@/components/crm/campos";
import { CopiarTexto } from "@/components/configuracoes/CopiarTexto";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { criarUsuario, type ResultadoDaCriacao } from "@/app/(app)/admin/acoes";

// Criar o acesso de alguém com e-mail e senha: nome, e-mail e papel. O resultado mostra o e-mail e
// a senha temporária com Copiar (só agora: depois, só redefinindo). Sem a chave secreta no servidor
// o formulário avisa e aponta para o convite por link.
export function CriarUsuario({ temChave }: { temChave: boolean }) {
  const [estado, agir] = useActionState<ResultadoDaCriacao, FormData>(criarUsuario, null);
  return (
    <div className="space-y-5">
      {!temChave && (
        <p role="status" className="rounded-dentro border border-aviso/40 bg-aviso/10 px-3 py-2 text-sm text-aviso-texto">
          Falta a chave secreta do Supabase no servidor (SUPABASE_SECRET_KEY). Enquanto isso, use o convite por link, logo abaixo.
        </p>
      )}
      <form
        action={agir}
        className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_9rem_auto] sm:items-end"
        onSubmit={(e) => {
          const formulario = e.currentTarget;
          setTimeout(() => formulario.reset(), 0);
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="novo-nome">Nome</Label>
          <Input id="novo-nome" name="nome" required minLength={2} maxLength={80} autoComplete="off" placeholder="Ana Souza" className="h-11" disabled={!temChave} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="novo-email">E-mail</Label>
          <Input id="novo-email" name="email" type="email" inputMode="email" required autoComplete="off" placeholder="ana@exemplo.com" className="h-11" disabled={!temChave} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="novo-papel">Papel</Label>
          <select id="novo-papel" name="papel" defaultValue="membro" className={CLASSE_CAMPO} disabled={!temChave}>
            <option value="membro">Membro</option>
            <option value="admin">Admin</option>
          </select>
        </div>
        <BotaoEnviar className="h-11 px-4" disabled={!temChave}>
          Criar acesso
        </BotaoEnviar>
      </form>

      {estado && !estado.ok && (
        <p role="alert" className="rounded-dentro border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-erro-texto">
          {estado.erro}
        </p>
      )}
      {estado?.ok && (
        <div role="status" className="space-y-3 rounded-dentro border border-sucesso/40 bg-sucesso/10 p-3" data-testid="acesso-criado">
          <p className="text-sm">
            Acesso de <strong>{estado.nome}</strong> criado como {estado.papel === "admin" ? "admin" : "membro"}
            {estado.enviado ? " e enviado por e-mail" : ""}. {estado.enviado ? "Se não chegar, passe os dados abaixo:" : "Passe estes dados para a pessoa:"}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <span className="text-xs font-medium text-texto-secundario">E-mail</span>
              <CopiarTexto texto={estado.email} rotulo="E-mail de acesso" />
            </div>
            <div className="space-y-1">
              <span className="text-xs font-medium text-texto-secundario">Senha temporária</span>
              <div data-testid="senha-temporaria">
                <CopiarTexto texto={estado.senha} rotulo="Senha temporária" />
              </div>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">A senha só aparece agora. No primeiro acesso a pessoa cria a dela; se perder, use &ldquo;Redefinir senha&rdquo; na lista.</p>
        </div>
      )}
    </div>
  );
}
