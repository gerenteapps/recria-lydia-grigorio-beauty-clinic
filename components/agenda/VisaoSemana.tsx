"use client";

import { cn } from "@/lib/utils";
import { diaDaChave, diaDaSemanaDoDia, nomeDoDia } from "@/lib/agenda/fuso";
import type { Compromisso } from "@/lib/agenda/tipos";
import { CartaoDoCompromisso } from "./CartaoDoCompromisso";

// Desktop: sete colunas (segunda a domingo) com os cartões compactos empilhados em ordem
// de hora. O cabeçalho de cada coluna leva para o dia na aba Dia.

export function VisaoSemana({ dias, diaSelecionado, hoje, porDia, fuso, aoEscolherDia }: { dias: string[]; diaSelecionado: string; hoje: string; porDia: Map<string, Compromisso[]>; fuso: string; aoEscolherDia: (dia: string) => void }) {
  return (
    <div className="grid grid-cols-7 gap-2" role="grid" aria-label="Semana">
      {dias.map((dia) => {
        const civil = diaDaChave(dia);
        const lista = porDia.get(dia) ?? [];
        const ehHoje = dia === hoje;
        return (
          <div key={dia} className="min-w-0" role="gridcell">
            <button
              type="button"
              onClick={() => aoEscolherDia(dia)}
              aria-current={ehHoje ? "date" : undefined}
              aria-label={`Abrir ${civil ? nomeDoDia(diaDaSemanaDoDia(civil, fuso)) : dia}, ${civil?.dia ?? ""}`}
              className={cn(
                "mb-2 flex h-12 w-full flex-col items-center justify-center rounded-controle text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                ehHoje && "bg-primary/10 text-primary-texto",
                dia === diaSelecionado && "ring-1 ring-ring",
              )}
            >
              <span className="text-[11px] uppercase tracking-wide text-muted-foreground">{civil ? nomeDoDia(diaDaSemanaDoDia(civil, fuso), "curto") : ""}</span>
              <span className="font-medium tabular-nums">{civil ? String(civil.dia).padStart(2, "0") : ""}</span>
            </button>
            {lista.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground" aria-label="Sem compromissos">
                —
              </p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {lista.map((c) => (
                  <li key={c.id}>
                    <CartaoDoCompromisso compromisso={c} fuso={fuso} compacto />
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
