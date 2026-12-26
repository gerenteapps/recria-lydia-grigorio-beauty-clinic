"use client";

import { useId } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { chaveDoDia, diaDaChave, somarDias } from "@/lib/agenda/fuso";

// Anterior · Hoje · Próximo + campo de data. `passo` = 1 (dia) ou 7 (semana).
// Alvos de 44 px. Quem navega é o pai (aoMudar recebe a chave "2026-06-10").

export function SeletorDeData({ dia, hoje, passo, aoMudar, className }: { dia: string; hoje: string; passo: 1 | 7; aoMudar: (dia: string) => void; className?: string }) {
  const id = useId();
  const civil = diaDaChave(dia) ?? diaDaChave(hoje);
  const anterior = civil ? chaveDoDia(somarDias(civil, -passo)) : hoje;
  const proximo = civil ? chaveDoDia(somarDias(civil, passo)) : hoje;
  const unidade = passo === 7 ? "Semana" : "Dia";
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)} role="group" aria-label="Escolher o dia">
      <Button type="button" variant="outline" size="icon" className="size-11" aria-label={`${unidade} anterior`} onClick={() => aoMudar(anterior)}>
        <ChevronLeft />
      </Button>
      <Button type="button" variant={dia === hoje ? "secondary" : "outline"} className="h-11 px-4" aria-pressed={dia === hoje} onClick={() => aoMudar(hoje)}>
        Hoje
      </Button>
      <Button type="button" variant="outline" size="icon" className="size-11" aria-label={`${unidade} seguinte`} onClick={() => aoMudar(proximo)}>
        <ChevronRight />
      </Button>
      <label htmlFor={id} className="sr-only">
        Ir para a data
      </label>
      <input
        id={id}
        type="date"
        value={dia}
        onChange={(e) => {
          if (diaDaChave(e.target.value)) aoMudar(e.target.value);
        }}
        className="h-11 min-w-0 rounded-controle border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
      />
    </div>
  );
}
