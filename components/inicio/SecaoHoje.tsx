import Link from "@/components/ui/link";
import { ArrowRight, CalendarDays, CheckCircle2, Circle } from "lucide-react";
import { EstadoVazio } from "@/components/layout/EstadoVazio";
import type { ItemDeHoje } from "@/modulos/tipos";
import { cn } from "@/lib/utils";

const ROTULO_DO_MODULO: Record<string, string> = { agenda: "Compromisso", atividades: "Tarefa", crm: "CRM", automacoes: "Automação", assinaturas: "Assinatura" };

// "Hoje": compromissos da agenda e tarefas do dia, por hora (o dia inteiro primeiro), no cartão
// branco do workspace, com a hora em algarismos tabulares e o status à direita.
export function SecaoHoje({ itens, disponivel, link }: { itens: ItemDeHoje[]; disponivel: boolean; link?: { href: string; rotulo: string } }) {
  return (
    <section aria-labelledby="titulo-hoje" className="respiro-cartao flex flex-col rounded-cartao border border-borda bg-superficie shadow-cartao">
      <header className="flex items-center justify-between gap-3">
        <h2 id="titulo-hoje" className="flex items-center gap-2 text-[15px] font-medium text-texto">
          <CalendarDays className="size-4 text-texto-secundario" aria-hidden /> Hoje
        </h2>
        {disponivel && link && (
          <Link href={link.href} className="inline-flex min-h-6 items-center gap-1 text-xs font-medium text-primario-texto underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anel-foco rounded-sm">
            {link.rotulo} <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        )}
      </header>
      {!disponivel ? (
        <EstadoVazio compacto className="mt-3" icone="calendar-days" titulo="Seu dia aparece aqui" texto="Com a Agenda ou as Atividades ligadas, os compromissos e as tarefas de hoje ficam nesta lista." />
      ) : itens.length === 0 ? (
        <EstadoVazio
          compacto
          tom="positivo"
          className="mt-3"
          icone="check"
          titulo="Nada marcado para hoje"
          texto="Sem compromissos nem tarefas para hoje. Bom momento para cuidar dos leads."
          acao={
            <Link href="/crm" className="inline-flex min-h-6 items-center gap-1 text-xs font-medium text-primario-texto underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anel-foco rounded-sm">
              Abrir o CRM <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          }
        />
      ) : (
        <ul className="mt-2 divide-y divide-borda">
          {itens.map((item) => {
            const linha = (
              <>
                <span className="w-12 shrink-0 text-[13px] text-texto-secundario tabular-nums">{item.hora ?? "dia"}</span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-sm font-medium text-texto", item.feito && "text-texto-secundario line-through")}>{item.titulo}</span>
                  <span className="block truncate text-xs text-texto-secundario">
                    {ROTULO_DO_MODULO[item.modulo] ?? item.modulo}
                    {item.detalhe ? ` · ${item.detalhe}` : ""}
                  </span>
                </span>
                {item.feito ? <CheckCircle2 className="size-4 shrink-0 text-sucesso" aria-label="Feito" /> : <Circle className="size-4 shrink-0 text-borda-forte" aria-hidden />}
              </>
            );
            return (
              <li key={`${item.modulo}-${item.id}`}>
                {item.href ? (
                  <Link href={item.href} className="-mx-2 flex min-h-12 items-center gap-3 rounded-dentro px-2 py-2 transition-colors duration-(--dur-cor) hover:bg-superficie-2">
                    {linha}
                  </Link>
                ) : (
                  <div className="flex min-h-12 items-center gap-3 py-2">{linha}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
