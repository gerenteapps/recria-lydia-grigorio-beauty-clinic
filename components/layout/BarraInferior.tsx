"use client";

import { useState } from "react";
import Link from "@/components/ui/link";
import { usePathname } from "next/navigation";
import { Ellipsis, LogOut } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { BotaoTema } from "./BotaoTema";
import { Icone } from "./Icone";
import { itemAtivo, type ItemDoShell } from "./MenuLateral";
import { cn } from "@/lib/utils";

// Barra inferior do celular (< md): 5 lugares — Início, até 3 módulos e "Mais" (Sheet com o resto,
// Configurações, tema e sair). Clara, com a linha de 1 px do tema; o ativo fica na tinta da cor,
// com o indicador no raio do chip (pílula só no estilo pílula) e os itens da folha no do controle.
// Alvos ≥ 44 px; respeita a área segura do aparelho. O item tocado fica marcado enquanto a página dele
// carrega, e a folha "Mais" só fecha quando a página nova chega (tocar na página atual fecha na hora).
export function BarraInferior({ fixos, restantes }: { fixos: ItemDoShell[]; restantes: ItemDoShell[] }) {
  const caminho = usePathname();
  // A folha fica aberta no caminho em que foi aberta: quando a página nova chega, o caminho muda e ela fecha
  const [abertaEm, setAbertaEm] = useState<string | null>(null);
  const aberto = abertaEm === caminho;
  const setAberto = (abrir: boolean) => setAbertaEm(abrir ? caminho : null);
  const maisAtivo = restantes.some((i) => itemAtivo(caminho, i.href));
  return (
    <>
      <nav aria-label="Menu do celular" className="fixed inset-x-0 bottom-0 z-40 border-t border-borda bg-superficie/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden">
        <ul className="grid grid-cols-5">
          {fixos.map((item) => {
            const ativo = itemAtivo(caminho, item.href);
            return (
              <li key={item.href}>
                <Link href={item.href} aria-current={ativo ? "page" : undefined} className={cn("group/item flex min-h-14 flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium text-texto-secundario", ativo ? "text-primario-texto" : "has-[[data-navegando]]:text-texto")}>
                  <span className={cn("grid h-7 w-12 place-items-center rounded-chip transition-colors duration-(--dur-cor)", ativo ? "bg-destaque-suave" : "group-has-[[data-navegando]]/item:bg-superficie-2")}>
                    <Icone nome={item.icone} className="size-5" />
                  </span>
                  <span className="max-w-full truncate">{item.rotulo}</span>
                </Link>
              </li>
            );
          })}
          <li>
            <button type="button" onClick={() => setAberto(true)} aria-haspopup="dialog" aria-expanded={aberto} className={cn("flex min-h-14 w-full flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium text-texto-secundario", maisAtivo && "text-primario-texto")}>
              <span className={cn("grid h-7 w-12 place-items-center rounded-chip transition-colors duration-(--dur-cor)", maisAtivo && "bg-destaque-suave")}>
                <Ellipsis className="size-5" aria-hidden />
              </span>
              <span>Mais</span>
            </button>
          </li>
        </ul>
      </nav>
      <Sheet open={aberto} onOpenChange={setAberto}>
        <SheetContent side="bottom" className="pb-[max(1rem,env(safe-area-inset-bottom))]">
          <SheetHeader>
            <SheetTitle>Mais</SheetTitle>
            <SheetDescription className="sr-only">Outros módulos e configurações</SheetDescription>
          </SheetHeader>
          <ul className="flex flex-col px-2">
            {restantes.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => caminho === item.href && setAberto(false)}
                  className={cn("flex min-h-12 items-center gap-3 rounded-controle px-3 text-sm font-medium hover:bg-superficie-2", itemAtivo(caminho, item.href) ? "bg-destaque-suave" : "has-[[data-navegando]]:bg-superficie-2")}
                >
                  <Icone nome={item.icone} className="size-5 text-texto-secundario" />
                  {item.rotulo}
                </Link>
              </li>
            ))}
            <li className="mt-1 flex items-center justify-between border-t border-borda px-3 pt-3">
              <span className="text-sm text-texto-secundario">Tema</span>
              <BotaoTema />
            </li>
            <li>
              <form action="/auth/sair" method="post">
                <button type="submit" className="flex min-h-12 w-full items-center gap-3 rounded-controle px-3 text-sm font-medium text-erro-texto hover:bg-destructive/10">
                  <LogOut className="size-5" aria-hidden /> Sair
                </button>
              </form>
            </li>
          </ul>
        </SheetContent>
      </Sheet>
    </>
  );
}
