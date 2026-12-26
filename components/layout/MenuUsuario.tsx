"use client";

import Link from "@/components/ui/link";
import { Home, LogOut, Moon, Settings, Shield, Sun, UserRound } from "lucide-react";
import { useTheme } from "next-themes";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { iniciais } from "@/lib/utils/formatos";

// Avatar no topo: cabeçalho (nome, e-mail, papel), Início, Minha conta, Administração (admin), Configurações, o tema
// (claro é o padrão; o escuro continua como opção, guardado no navegador) e Sair (POST).
export function MenuUsuario({ nome, email, avatarUrl, papel, soSair = false }: { nome: string; email: string; avatarUrl: string | null; papel: "admin" | "membro"; /** Na troca obrigatória da senha: só o cabeçalho, o tema e o Sair. */ soSair?: boolean }) {
  const { resolvedTheme, setTheme } = useTheme();
  const escuro = resolvedTheme === "dark";
  return (
    <>
      <form id="formulario-sair" action="/auth/sair" method="post" className="hidden" />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<button type="button" aria-label="Menu do usuário" className="grid size-11 shrink-0 place-items-center rounded-full focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-anel-foco" />}
        >
          <Avatar className="size-8">
            {avatarUrl && <AvatarImage src={avatarUrl} alt="" />}
            <AvatarFallback className="bg-destaque-suave text-xs font-medium text-primario-texto">{iniciais(nome)}</AvatarFallback>
          </Avatar>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="flex items-center gap-3 py-2">
              <Avatar className="size-10">
                {avatarUrl && <AvatarImage src={avatarUrl} alt="" />}
                <AvatarFallback className="bg-destaque-suave text-sm font-medium text-primario-texto">{iniciais(nome)}</AvatarFallback>
              </Avatar>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate font-medium text-foreground">{nome}</span>
                <span className="truncate text-xs font-normal text-muted-foreground">{email}</span>
                <span className="text-[11px] font-normal text-muted-foreground">{papel === "admin" ? "Administrador" : "Membro da equipe"}</span>
              </span>
            </DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            {!soSair && (
              <>
                <DropdownMenuItem render={<Link href="/" />}>
                  <Home /> Início
                </DropdownMenuItem>
                <DropdownMenuItem render={<Link href="/configuracoes/conta" />}>
                  <UserRound /> Minha conta
                </DropdownMenuItem>
                {papel === "admin" && (
                  <DropdownMenuItem render={<Link href="/admin" />}>
                    <Shield /> Administração
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem render={<Link href="/configuracoes" />}>
                  <Settings /> Configurações
                </DropdownMenuItem>
              </>
            )}
            <DropdownMenuItem onClick={() => setTheme(escuro ? "light" : "dark")}>
              {escuro ? <Sun /> : <Moon />} {escuro ? "Usar o tema claro" : "Usar o tema escuro"}
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" render={<button type="submit" form="formulario-sair" />}>
            <LogOut /> Sair
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
