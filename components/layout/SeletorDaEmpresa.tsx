"use client";

import Link from "@/components/ui/link";
import { Building2, ChevronsUpDown, Palette, Settings, Users } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

// O "Acme Corporation ⌃⌄" do workspace do ecomflow: a empresa de quem está logado. Cada pessoa é
// de uma empresa só; o menu leva ao que é dela (dados, equipe e aparência para o admin).
export function SeletorDaEmpresa({ nome, ehAdmin, className }: { nome: string; ehAdmin: boolean; className?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={`Empresa: ${nome}`}
            className={cn(
              "inline-flex h-9 max-w-56 min-w-0 items-center gap-2 rounded-controle border border-borda bg-superficie pr-2 pl-2.5 text-[13px] font-medium text-texto transition-colors duration-(--dur-cor) hover:bg-superficie-2 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-anel-foco data-popup-open:bg-superficie-2",
              className,
            )}
          />
        }
      >
        <Building2 className="size-3.5 shrink-0 text-texto-secundario" aria-hidden />
        <span className="truncate">{nome}</span>
        <ChevronsUpDown className="size-3.5 shrink-0 text-texto-secundario" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col gap-0.5 px-2 py-1.5">
            <span className="truncate text-sm font-medium text-texto">{nome}</span>
            <span className="text-xs font-normal text-texto-secundario">Sua empresa neste sistema</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href="/configuracoes" />}>
          <Settings /> Dados da empresa
        </DropdownMenuItem>
        {ehAdmin && (
          <>
            <DropdownMenuItem render={<Link href="/admin/usuarios" />}>
              <Users /> Usuários e convites
            </DropdownMenuItem>
            <DropdownMenuItem render={<Link href="/configuracoes/aparencia" />}>
              <Palette /> Aparência
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
