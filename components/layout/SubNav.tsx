"use client";

import Link from "@/components/ui/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

// Abas de um módulo (Funil · Leads · Funis e etapas) no segmento do workspace do ecomflow: fundo
// rebaixado, a ativa em branco com a linha do tema. Rolagem horizontal contida no celular. `raiz`
// é a aba que só fica ativa no caminho exato (padrão: a primeira). A aba clicada clareia enquanto a
// página dela carrega.
export function SubNav({ itens, raiz, className, rotulo = "Seções" }: { itens: { href: string; rotulo: string }[]; raiz?: string; className?: string; rotulo?: string }) {
  const caminho = usePathname();
  const exata = raiz ?? itens[0]?.href;
  return (
    <nav aria-label={rotulo} className={cn("rolagem-sem-barra -mx-4 overflow-x-auto px-4 md:mx-0 md:px-0", className)}>
      <ul className="flex w-max gap-0.5 rounded-controle border border-borda bg-superficie-2 p-0.5">
        {itens.map((item) => {
          const ativo = caminho === item.href || (item.href !== exata && caminho.startsWith(item.href + "/"));
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={ativo ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-9 items-center rounded-[max(2px,calc(var(--raio-controle)-3px))] border border-transparent px-3 text-[13px] font-medium whitespace-nowrap text-texto-secundario transition-[color,background-color,border-color] duration-(--dur-cor) hover:text-texto focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-anel-foco",
                  ativo ? "border-borda bg-superficie text-texto shadow-no" : "has-[[data-navegando]]:bg-superficie/70 has-[[data-navegando]]:text-texto",
                )}
              >
                {item.rotulo}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
