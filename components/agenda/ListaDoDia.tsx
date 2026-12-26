"use client";

import { CalendarOff, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatarDiaCurto, formatarDiaLongo, type DiaCivil } from "@/lib/agenda/fuso";
import type { Compromisso } from "@/lib/agenda/tipos";
import { CartaoDoCompromisso } from "./CartaoDoCompromisso";

// Lista dos compromissos de um dia (já filtrados e em ordem de hora) com o estado vazio.
// Usada no celular (um painel por dia, com swipe) e na aba Dia do desktop.

export function ListaDoDia({ dia, compromissos, fuso, aoNovo, compacto = false }: { dia: DiaCivil; compromissos: Compromisso[]; fuso: string; aoNovo?: () => void; compacto?: boolean }) {
  if (compromissos.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-cartao border border-dashed px-4 py-10 text-center">
        <CalendarOff className="size-8 text-muted-foreground" aria-hidden />
        <p className="text-sm text-muted-foreground">Nenhum compromisso em {formatarDiaCurto(dia, fuso)}.</p>
        {aoNovo && (
          <Button type="button" variant="outline" className="h-11" onClick={aoNovo}>
            <Plus /> Novo compromisso
          </Button>
        )}
      </div>
    );
  }
  return (
    <ul className="flex flex-col gap-2" aria-label={`Compromissos de ${formatarDiaLongo(dia, fuso)}`}>
      {compromissos.map((c) => (
        <li key={c.id}>
          <CartaoDoCompromisso compromisso={c} fuso={fuso} compacto={compacto} />
        </li>
      ))}
    </ul>
  );
}
