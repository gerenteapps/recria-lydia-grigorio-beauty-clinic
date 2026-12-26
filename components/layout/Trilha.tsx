"use client";

import Link from "@/components/ui/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

// Trilha do topo ("Início › CRM › Leads"), como o "Home › Orders" do workspace do ecomflow. Os
// rótulos vêm dos itens do menu (módulos ligados) e das subpáginas conhecidas; um trecho sem nome
// no fim (um id) vira "Detalhe", e no meio é pulado.

export type RotulosDaTrilha = Record<string, string>;

export function migalhas(caminho: string, rotulos: RotulosDaTrilha): { href: string; rotulo: string }[] {
  const lista = [{ href: "/", rotulo: "Início" }];
  const partes = caminho.split("/").filter(Boolean);
  partes.forEach((_, i) => {
    const href = `/${partes.slice(0, i + 1).join("/")}`;
    const rotulo = rotulos[href];
    if (rotulo) lista.push({ href, rotulo });
    else if (i === partes.length - 1) lista.push({ href, rotulo: "Detalhe" });
  });
  return lista;
}

export function Trilha({ rotulos, className }: { rotulos: RotulosDaTrilha; className?: string }) {
  const caminho = usePathname();
  const lista = migalhas(caminho, rotulos);
  return (
    <nav aria-label="Trilha" className={cn("min-w-0", className)}>
      <ol className="flex min-w-0 items-center gap-1.5 text-[13px]">
        {lista.map((m, i) => {
          const ultima = i === lista.length - 1;
          return (
            <li key={m.href} className={cn("flex min-w-0 items-center gap-1.5", !ultima && "shrink-0")}>
              {i > 0 && <ChevronRight className="size-3.5 shrink-0 text-texto-secundario/70" aria-hidden />}
              {ultima ? (
                <span aria-current="page" className="truncate font-medium text-texto">
                  {m.rotulo}
                </span>
              ) : (
                <Link href={m.href} className="truncate rounded-sm text-texto-secundario transition-colors duration-(--dur-cor) hover:text-texto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anel-foco">
                  {m.rotulo}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
