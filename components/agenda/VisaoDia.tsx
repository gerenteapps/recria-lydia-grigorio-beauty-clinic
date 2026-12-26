"use client";

import { useLayoutEffect, useRef } from "react";
import { diaDaChave, formatarDiaLongo } from "@/lib/agenda/fuso";
import type { Compromisso } from "@/lib/agenda/tipos";
import { ListaDoDia } from "./ListaDoDia";

// Celular: um painel por dia da semana carregada, lado a lado, com scroll-snap horizontal
// (deslizar muda o dia). O contêiner é o único que rola na horizontal
// (overscroll-behavior-x: contain); a página em si nunca ganha barra horizontal.
// Painéis fora da tela ficam `inert` (nem foco nem clique vai parar neles).

export function VisaoDia({ dias, diaSelecionado, porDia, fuso, aoMudarDia, aoNovo }: { dias: string[]; diaSelecionado: string; porDia: Map<string, Compromisso[]>; fuso: string; aoMudarDia: (dia: string) => void; aoNovo: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const indice = Math.max(0, dias.indexOf(diaSelecionado));
  const indiceVisto = useRef(indice);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  // A prop mudou (botões, campo de data, F5): posiciona o painel certo sem animar
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !el.clientWidth) return;
    const atual = Math.round(el.scrollLeft / el.clientWidth);
    if (atual !== indice) el.scrollTo({ left: indice * el.clientWidth, behavior: "auto" });
    indiceVisto.current = indice;
  }, [indice, dias]);

  function aoRolar() {
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => {
      const el = ref.current;
      if (!el || !el.clientWidth) return;
      const i = Math.round(el.scrollLeft / el.clientWidth);
      const dia = dias[i];
      if (i !== indiceVisto.current && dia) {
        indiceVisto.current = i;
        aoMudarDia(dia);
      }
    }, 120);
  }

  return (
    <div
      ref={ref}
      onScroll={aoRolar}
      data-testid="visao-dia"
      role="region"
      aria-label="Dias da semana; deslize para o lado para mudar o dia"
      className="-mx-1 flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {dias.map((dia) => {
        const civil = diaDaChave(dia);
        const ativo = dia === diaSelecionado;
        return (
          <section key={dia} className="w-full shrink-0 snap-start px-1" aria-label={civil ? formatarDiaLongo(civil, fuso) : dia} inert={!ativo} aria-hidden={!ativo}>
            {civil && <ListaDoDia dia={civil} compromissos={porDia.get(dia) ?? []} fuso={fuso} aoNovo={aoNovo} />}
          </section>
        );
      })}
    </div>
  );
}
