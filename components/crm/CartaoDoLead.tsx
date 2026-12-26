"use client";

import Link from "@/components/ui/link";
import { ArrowRightLeft, Clock } from "lucide-react";
import type { Lead } from "@/modulos/crm/dal";
import { cn } from "@/lib/utils";
import { duracaoDesde, iniciais, moeda } from "@/lib/utils/formatos";

// Cartão do kanban: iniciais, nome, valor, 1ª etiqueta e tempo na etapa. O corpo é um link para a
// ficha (sheet); "Mover para" é um botão à parte (link não pode conter botão). Arrastável no
// desktop quando a pessoa pode escrever. Alvo ≥ 44 px.
export function CartaoDoLead({
  lead,
  href,
  agora,
  arrastavel,
  aoPedirMover,
  aoComecarArrasto,
  movendo = false,
}: {
  lead: Lead;
  href: string;
  agora: Date;
  arrastavel: boolean;
  aoPedirMover?: () => void;
  aoComecarArrasto?: () => void;
  movendo?: boolean;
}) {
  const etiqueta = lead.etiquetas[0];
  return (
    <article
      draggable={arrastavel}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/x-lead", lead.id);
        e.dataTransfer.effectAllowed = "move";
        aoComecarArrasto?.();
      }}
      aria-busy={movendo || undefined}
      className={cn(
        "group relative rounded-dentro border border-borda bg-superficie text-texto shadow-no transition-[opacity,transform,border-color,box-shadow] duration-(--dur-cor) hover:border-borda-forte hover:shadow-cartao",
        arrastavel && "md:cursor-grab md:active:cursor-grabbing",
        movendo && "opacity-60",
      )}
      data-lead={lead.id}
    >
      <Link href={href} scroll={false} className={cn("block min-h-11 rounded-dentro p-3 focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-anel-foco", aoPedirMover ? "pr-28 md:pr-12" : "pr-3")}>
        <span className="flex items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-destaque-suave text-[11px] font-medium text-primario-texto" aria-hidden>
            {iniciais(lead.nome)}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-texto">{lead.nome}</span>
            {lead.valor_estimado_centavos > 0 && <span className="block text-xs text-texto-secundario tabular-nums">{moeda(lead.valor_estimado_centavos, { semCentavos: true })}</span>}
          </span>
        </span>
        <span className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-texto-secundario">
          {etiqueta && <span className="max-w-32 truncate rounded-selo border border-borda bg-superficie-2 px-2 py-0.5 font-medium text-texto">{etiqueta}</span>}
          {lead.etiquetas.length > 1 && <span>+{lead.etiquetas.length - 1}</span>}
          <span className="inline-flex items-center gap-1" title="Tempo nesta etapa">
            <Clock className="size-3" aria-hidden />
            {duracaoDesde(lead.etapa_desde, agora)}
          </span>
          {lead.responsavel?.nome && <span className="truncate">· {lead.responsavel.nome.split(" ")[0]}</span>}
        </span>
      </Link>
      {aoPedirMover && (
        <button
          type="button"
          onClick={aoPedirMover}
          aria-label={`Mover ${lead.nome} para outra etapa`}
          title="Mover para"
          className="absolute top-1.5 right-1.5 inline-flex h-11 items-center gap-1.5 rounded-dentro px-3 text-xs font-medium text-texto-secundario transition-colors hover:bg-superficie-2 hover:text-texto focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-anel-foco md:w-11 md:justify-center md:px-0"
        >
          <ArrowRightLeft className="size-4" aria-hidden />
          <span className="md:hidden" aria-hidden>
            Mover para
          </span>
        </button>
      )}
    </article>
  );
}
