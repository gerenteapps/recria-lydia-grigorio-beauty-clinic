"use client";

import { Flag } from "lucide-react";
import { cn } from "@/lib/utils";
import { PRIORIDADES } from "@/lib/atividades/agrupar";

// Prioridade em 4 pontos (1 urgente · 2 alta · 3 normal · 4 baixa), como bandeiras.
// Cada alvo tem 44 px. `PontosDePrioridade` é a versão só de leitura, para a lista.

export type Prioridade = 1 | 2 | 3 | 4;

const COR: Record<Prioridade, string> = {
  1: "text-destructive",
  2: "text-aviso",
  3: "text-primary-texto",
  4: "text-muted-foreground",
};

export function SeletorDePrioridade({ valor, aoMudar, className }: { valor: Prioridade; aoMudar: (p: Prioridade) => void; className?: string }) {
  return (
    <div role="radiogroup" aria-label="Prioridade" className={cn("flex items-center rounded-controle border", className)}>
      {([1, 2, 3, 4] as const).map((p) => (
        <button
          key={p}
          type="button"
          role="radio"
          aria-checked={valor === p}
          aria-label={`Prioridade ${PRIORIDADES[p].rotulo}`}
          title={PRIORIDADES[p].rotulo}
          onClick={() => aoMudar(p)}
          className={cn("grid size-11 place-items-center rounded-[max(2px,calc(var(--raio-controle)-1px))] transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50", valor === p && "bg-accent")}
        >
          <Flag className={cn("size-4", COR[p], valor !== p && "opacity-40")} fill={valor === p ? "currentColor" : "none"} aria-hidden />
        </button>
      ))}
    </div>
  );
}

export function PontosDePrioridade({ valor, className }: { valor: number; className?: string }) {
  const p = (valor === 1 || valor === 2 || valor === 3 || valor === 4 ? valor : 3) as Prioridade;
  if (p === 3) return null; // normal não polui a lista
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs", COR[p], className)} aria-label={`Prioridade ${PRIORIDADES[p].rotulo}`} title={PRIORIDADES[p].rotulo}>
      <Flag className="size-3.5" fill="currentColor" aria-hidden />
      <span className="sr-only sm:not-sr-only">{PRIORIDADES[p].rotulo}</span>
    </span>
  );
}
