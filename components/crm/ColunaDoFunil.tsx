"use client";

import { useState } from "react";
import type { Etapa } from "@/modulos/crm/dal";
import { cn } from "@/lib/utils";
import { moeda } from "@/lib/utils/formatos";

const MARCA_DO_TIPO: Record<Etapa["tipo"], string> = { normal: "bg-texto-secundario/50", ganho: "bg-sucesso-cheio", perdido: "bg-erro-cheio" };

// Uma coluna do kanban (desktop), no visual workspace: coluna clara (o fundo tingido do tema) com
// os cartões brancos; cabeçalho com nome, contagem e soma; recebe o cartão arrastado.
export function ColunaDoFunil({
  etapa,
  total,
  valorCentavos,
  aceitaSoltar,
  aoSoltar,
  children,
}: {
  etapa: Etapa;
  total: number;
  valorCentavos: number;
  aceitaSoltar: boolean;
  aoSoltar: (leadId: string) => void;
  children: React.ReactNode;
}) {
  const [sobre, setSobre] = useState(false);
  return (
    <section
      aria-label={`${etapa.nome}: ${total} ${total === 1 ? "lead" : "leads"}`}
      onDragOver={(e) => {
        if (!aceitaSoltar || !e.dataTransfer.types.includes("text/x-lead")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (!sobre) setSobre(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSobre(false);
      }}
      onDrop={(e) => {
        setSobre(false);
        const leadId = e.dataTransfer.getData("text/x-lead");
        if (leadId) {
          e.preventDefault();
          aoSoltar(leadId);
        }
      }}
      className={cn("flex w-full shrink-0 flex-col rounded-cartao border border-borda bg-fundo md:w-72 transition-colors duration-(--dur-cor)", sobre && "border-primario/60 bg-destaque-suave")}
    >
      <header className="flex items-center gap-2 px-3 pt-3 pb-1">
        <span className={cn("size-2 shrink-0 rounded-full", MARCA_DO_TIPO[etapa.tipo])} aria-hidden />
        <h2 className="min-w-0 flex-1 truncate text-[13px] font-medium text-texto">{etapa.nome}</h2>
        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-selo border border-borda bg-superficie px-1.5 text-[11px] font-medium text-texto-secundario tabular-nums">{total}</span>
      </header>
      <p className="px-3 pb-2 text-xs text-texto-secundario tabular-nums">{valorCentavos > 0 ? moeda(valorCentavos, { semCentavos: true }) : " "}</p>
      <div className="flex min-h-24 flex-1 flex-col gap-2 px-2 pb-2">{children}</div>
    </section>
  );
}
