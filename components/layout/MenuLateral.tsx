"use client";

import Link from "@/components/ui/link";
import { usePathname } from "next/navigation";
import { Icone } from "./Icone";
import { cn } from "@/lib/utils";

export interface ItemDoShell {
  href: string;
  rotulo: string;
  icone: string;
  /** Subitens do módulo (aparecem quando o módulo está ativo). */
  filhos?: { href: string; rotulo: string; icone: string }[];
}

export function itemAtivo(caminho: string, href: string): boolean {
  return href === "/" ? caminho === "/" : caminho === href || caminho.startsWith(href + "/");
}

// Menu lateral (≥ md), no desenho do workspace do ecomflow: ícone Lucide de 16 px e rótulo de
// 14 px; o ativo ganha o fundo verde-claro na matiz da cor e o texto escuro. Os subitens do
// módulo ativo descem numa linha à esquerda. Recolhido, vira um trilho de ícones. O item clicado fica
// marcado (fundo do hover) enquanto a página dele carrega; a tela atual fica até a nova chegar.
export function MenuLateral({ itens, recolhido = false }: { itens: ItemDoShell[]; recolhido?: boolean }) {
  const caminho = usePathname();
  return (
    <nav aria-label="Menu principal" className="flex flex-col gap-0.5">
      {itens.map((item) => {
        const ativo = itemAtivo(caminho, item.href);
        return (
          <div key={item.href}>
            <Link
              href={item.href}
              aria-current={ativo ? "page" : undefined}
              aria-label={recolhido ? item.rotulo : undefined}
              title={recolhido ? item.rotulo : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-controle text-sm text-texto-secundario transition-colors duration-(--dur-cor) hover:bg-superficie-2 hover:text-texto focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-anel-foco",
                recolhido ? "mx-auto size-10 justify-center" : "min-h-9 px-2.5 py-1.5",
                ativo ? "bg-destaque-suave font-medium text-texto hover:bg-destaque-suave" : "has-[[data-navegando]]:bg-superficie-2 has-[[data-navegando]]:text-texto",
              )}
            >
              <Icone nome={item.icone} className="size-4 shrink-0" />
              {!recolhido && <span className="truncate">{item.rotulo}</span>}
            </Link>
            {!recolhido && ativo && item.filhos && item.filhos.length > 0 && (
              <ul className="mt-0.5 mb-1.5 ml-[17px] flex flex-col gap-0.5 border-l border-borda pl-2.5">
                {item.filhos.map((filho) => {
                  const filhoAtivo = caminho === filho.href || (filho.href !== item.href && caminho.startsWith(filho.href + "/"));
                  return (
                    <li key={filho.href}>
                      <Link
                        href={filho.href}
                        aria-current={filhoAtivo ? "page" : undefined}
                        className={cn(
                          "flex min-h-8 items-center gap-2 rounded-controle px-2 text-[13px] text-texto-secundario transition-colors duration-(--dur-cor) hover:text-texto focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-anel-foco",
                          filhoAtivo ? "font-medium text-texto" : "has-[[data-navegando]]:text-texto",
                        )}
                      >
                        <Icone nome={filho.icone} className="size-3.5 shrink-0" />
                        <span className="truncate">{filho.rotulo}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </nav>
  );
}
