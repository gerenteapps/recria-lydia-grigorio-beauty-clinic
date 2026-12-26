import Link from "@/components/ui/link";
import { ArrowRight, CircleAlert } from "lucide-react";
import { Icone } from "@/components/layout/Icone";
import type { ItemDeAtencao } from "@/modulos/tipos";
import { cn } from "@/lib/utils";

// "Pede atenção": os blocos do "Order issues" do workspace do ecomflow. Cada bloco traz a
// quantidade, o que é e leva à lista já filtrada (tarefas atrasadas, leads parados, cobranças
// pendentes, faltas na agenda). A frase do topo do Início aponta para cá (#atencao).
export function PedeAtencao({ itens }: { itens: ItemDeAtencao[] }) {
  if (itens.length === 0) return null;
  const total = itens.reduce((soma, i) => soma + i.quantidade, 0);
  const primeiroComAlgo = itens.find((i) => i.quantidade > 0);
  return (
    <section id="atencao" aria-labelledby="titulo-atencao" className="respiro-cartao scroll-mt-20 rounded-cartao border border-borda bg-superficie shadow-cartao">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id="titulo-atencao" className="flex items-center gap-2 text-[15px] font-medium text-texto">
          <CircleAlert className="size-4 text-texto-secundario" aria-hidden /> Pede atenção
        </h2>
        <p className="flex items-center gap-3 text-xs text-texto-secundario">
          {total > 0 ? (
            <span>
              <span className="font-medium text-erro tabular-nums">{total}</span> {total === 1 ? "pendente" : "pendentes"}
            </span>
          ) : (
            <span className="text-sucesso">Tudo em dia</span>
          )}
          {primeiroComAlgo && (
            <Link href={primeiroComAlgo.href} className="inline-flex min-h-6 items-center gap-1 font-medium text-primario-texto underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anel-foco rounded-sm">
              Resolver agora <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          )}
        </p>
      </header>
      <ul className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {itens.map((item) => (
          <li key={item.id}>
            <Link
              href={item.href}
              className="group flex min-h-[92px] flex-col justify-between gap-3 rounded-dentro border border-transparent bg-superficie-2/70 p-3 transition-colors duration-(--dur-cor) hover:border-borda hover:bg-superficie-2 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-anel-foco"
            >
              <span className="flex items-start justify-between gap-2">
                <Icone nome={item.icone} className="mt-0.5 size-4 shrink-0 text-texto-secundario" />
                <span className={cn("text-xl leading-none font-medium tabular-nums", item.quantidade > 0 ? "text-texto" : "text-texto-secundario")}>{item.quantidade}</span>
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] leading-snug font-medium text-texto">{item.rotulo}</span>
                <span className="block text-[11px] leading-snug text-texto-secundario">{item.detalhe}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
