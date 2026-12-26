"use client";

import Link from "@/components/ui/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

// Abas do módulo no segmento do workspace: Assinaturas · Planos · Clientes · Cobranças.
// "Assinaturas" só fica ativa na raiz (e em /nova); as outras pelo prefixo. Rolagem contida no celular.
const ITENS = [
  { href: "/assinaturas", rotulo: "Assinaturas" },
  { href: "/assinaturas/planos", rotulo: "Planos" },
  { href: "/assinaturas/clientes", rotulo: "Clientes" },
  { href: "/assinaturas/cobrancas", rotulo: "Cobranças" },
];

export function AbasDeAssinaturas() {
  const caminho = usePathname();
  return (
    <nav aria-label="Seções de Assinaturas" className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <ul className="flex w-max gap-0.5 rounded-controle border border-borda bg-superficie-2 p-0.5">
        {ITENS.map((item) => {
          const ativo = item.href === "/assinaturas" ? caminho === "/assinaturas" || caminho === "/assinaturas/nova" : caminho === item.href || caminho.startsWith(`${item.href}/`);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={ativo ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-9 items-center rounded-[max(2px,calc(var(--raio-controle)-3px))] border border-transparent px-3 text-[13px] font-medium whitespace-nowrap text-texto-secundario transition-[color,background-color,border-color] duration-(--dur-cor) hover:text-texto focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-anel-foco",
                  ativo && "border-borda bg-superficie text-texto shadow-no",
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
