"use client";

import { useState, useTransition } from "react";
import { Ellipsis, KeyRound, Pencil, UserRoundCheck, UserRoundX } from "lucide-react";
import { toast } from "sonner";
import { CLASSE_CAMPO } from "@/components/crm/campos";
import { CopiarTexto } from "@/components/configuracoes/CopiarTexto";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ativarUsuarioDe, editarUsuario, mudarPapelDe, redefinirSenhaDe, type ResultadoDaSenha } from "@/app/(app)/admin/acoes";
import { cn } from "@/lib/utils";
import { iniciais, tempoRelativo } from "@/lib/utils/formatos";

export type PessoaDaLista = {
  id: string;
  nome: string;
  email: string;
  papel: "admin" | "membro";
  ativo: boolean;
  senha_temporaria: boolean;
  ultimo_login_em: string | null;
  criado_em: string;
};

type Resultado = { ok: true; mensagem?: string } | { ok: false; erro: string };
type Dialogo = { tipo: "editar"; pessoa: PessoaDaLista } | { tipo: "senha"; pessoa: PessoaDaLista; resultado: ResultadoDaSenha | null } | null;

const TRINTA_DIAS = 30 * 24 * 60 * 60 * 1000;

// Quem tem acesso: avatar, nome, e-mail, último acesso e selos (senha temporária, sem acesso há 30
// dias, desativado); o papel num select; "Mais ações" com editar, redefinir senha e desativar.
// Você não muda a si mesmo por aqui; o banco garante que sempre sobra um admin.
export function ListaDeUsuarios({ pessoas, usuarioId, agoraIso }: { pessoas: PessoaDaLista[]; usuarioId: string; agoraIso: string }) {
  const [pendente, iniciar] = useTransition();
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const agora = new Date(agoraIso);
  const rodar = (fazer: () => Promise<Resultado>) =>
    iniciar(async () => {
      const r = await fazer();
      if (r.ok) toast.success(r.mensagem ?? "Feito.");
      else toast.error(r.erro);
    });

  return (
    <>
      <ul className="divide-y" aria-busy={pendente || undefined}>
        {pessoas.map((p) => {
          const eu = p.id === usuarioId;
          const semAcesso = p.ativo && (!p.ultimo_login_em || agora.getTime() - new Date(p.ultimo_login_em).getTime() > TRINTA_DIAS);
          return (
            <li key={p.id} className={cn("flex flex-wrap items-center gap-3 py-3", !p.ativo && "opacity-70")} data-testid={`usuario-${p.email}`}>
              <Avatar className="size-10">
                <AvatarFallback className="bg-primary/15 text-sm font-semibold text-primary-texto">{iniciais(p.nome)}</AvatarFallback>
              </Avatar>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-medium">
                    {p.nome}
                    {eu ? " (você)" : ""}
                  </span>
                  {!p.ativo && <Badge variant="secondary">desativado</Badge>}
                  {p.ativo && p.senha_temporaria && <Badge variant="aviso">senha temporária</Badge>}
                  {semAcesso && !p.senha_temporaria && (
                    <Badge variant="outline" className="text-texto-secundario">
                      {p.ultimo_login_em ? "sem acesso há 30 dias" : "nunca entrou"}
                    </Badge>
                  )}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {p.email}
                  {p.ultimo_login_em && <> · entrou {tempoRelativo(p.ultimo_login_em, agora)}</>}
                </span>
              </span>
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <select
                  key={p.papel}
                  aria-label={`Papel de ${p.nome}`}
                  defaultValue={p.papel}
                  disabled={eu || pendente || !p.ativo}
                  onChange={(e) => rodar(() => mudarPapelDe(p.id, e.target.value as "admin" | "membro"))}
                  className={cn(CLASSE_CAMPO, "flex-1 sm:w-36")}
                >
                  <option value="membro">Membro</option>
                  <option value="admin">Admin</option>
                </select>
                {!eu && (
                  <DropdownMenu>
                    <DropdownMenuTrigger render={<Button type="button" variant="outline" size="icon" aria-label={`Mais ações de ${p.nome}`} disabled={pendente} />}>
                      <Ellipsis aria-hidden />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-60">
                      <DropdownMenuItem onClick={() => setDialogo({ tipo: "editar", pessoa: p })}>
                        <Pencil /> Editar nome e e-mail
                      </DropdownMenuItem>
                      {p.ativo && (
                        <DropdownMenuItem onClick={() => setDialogo({ tipo: "senha", pessoa: p, resultado: null })}>
                          <KeyRound /> Redefinir senha
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant={p.ativo ? "destructive" : undefined} onClick={() => rodar(() => ativarUsuarioDe(p.id, !p.ativo))}>
                        {p.ativo ? <UserRoundX /> : <UserRoundCheck />} {p.ativo ? "Desativar acesso" : "Reativar acesso"}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <Dialog open={dialogo?.tipo === "editar"} onOpenChange={(aberto) => !aberto && setDialogo(null)}>
        <DialogContent className="sm:max-w-md">
          {dialogo?.tipo === "editar" && (
            <form
              action={(dados) =>
                iniciar(async () => {
                  const r = await editarUsuario(dialogo.pessoa.id, dados);
                  if (r.ok) {
                    toast.success(r.mensagem ?? "Dados salvos.");
                    setDialogo(null);
                  } else toast.error(r.erro);
                })
              }
              className="space-y-4"
            >
              <DialogHeader>
                <DialogTitle>Editar {dialogo.pessoa.nome}</DialogTitle>
                <DialogDescription>Trocar o e-mail muda o login da pessoa: avise antes.</DialogDescription>
              </DialogHeader>
              <fieldset disabled={pendente} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="editar-nome">Nome</Label>
                  <Input id="editar-nome" name="nome" defaultValue={dialogo.pessoa.nome} required minLength={2} maxLength={80} className="h-11" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="editar-email">E-mail</Label>
                  <Input id="editar-email" name="email" type="email" inputMode="email" defaultValue={dialogo.pessoa.email} required className="h-11" />
                </div>
              </fieldset>
              <DialogFooter>
                <Button type="button" variant="ghost" className="h-11" onClick={() => setDialogo(null)}>
                  Cancelar
                </Button>
                <Button type="submit" className="h-11" disabled={pendente}>
                  Salvar
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={dialogo?.tipo === "senha"} onOpenChange={(aberto) => !aberto && setDialogo(null)}>
        <DialogContent className="sm:max-w-md">
          {dialogo?.tipo === "senha" && (
            <>
              <DialogHeader>
                <DialogTitle>Redefinir a senha de {dialogo.pessoa.nome}</DialogTitle>
                <DialogDescription>
                  {dialogo.resultado?.ok ? "Passe a senha nova para a pessoa. Ela troca no primeiro acesso." : "A senha atual deixa de valer na hora. A pessoa recebe uma senha temporária e cria a dela ao entrar."}
                </DialogDescription>
              </DialogHeader>
              {dialogo.resultado?.ok ? (
                <div className="space-y-3" role="status" data-testid="senha-redefinida">
                  <div className="space-y-1">
                    <span className="text-xs font-medium text-texto-secundario">E-mail</span>
                    <CopiarTexto texto={dialogo.resultado.email} rotulo="E-mail de acesso" />
                  </div>
                  <div className="space-y-1">
                    <span className="text-xs font-medium text-texto-secundario">Senha temporária</span>
                    <CopiarTexto texto={dialogo.resultado.senha} rotulo="Senha temporária" />
                  </div>
                  <p className="text-xs text-muted-foreground">{dialogo.resultado.enviado ? "Também enviamos por e-mail. " : ""}A senha só aparece agora.</p>
                </div>
              ) : dialogo.resultado && !dialogo.resultado.ok ? (
                <p role="alert" className="rounded-dentro border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-erro-texto">
                  {dialogo.resultado.erro}
                </p>
              ) : null}
              <DialogFooter>
                {dialogo.resultado?.ok ? (
                  <Button type="button" className="h-11" onClick={() => setDialogo(null)}>
                    Fechar
                  </Button>
                ) : (
                  <>
                    <Button type="button" variant="ghost" className="h-11" onClick={() => setDialogo(null)}>
                      Cancelar
                    </Button>
                    <Button
                      type="button"
                      className="h-11"
                      disabled={pendente}
                      onClick={() =>
                        iniciar(async () => {
                          const r = await redefinirSenhaDe(dialogo.pessoa.id);
                          setDialogo({ tipo: "senha", pessoa: dialogo.pessoa, resultado: r });
                        })
                      }
                    >
                      Gerar senha nova
                    </Button>
                  </>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
