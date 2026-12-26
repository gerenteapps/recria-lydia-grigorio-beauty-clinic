"use client";

import { Check } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { Etapa } from "@/modulos/crm/dal";
import { cn } from "@/lib/utils";

const MARCA_DO_TIPO: Record<Etapa["tipo"], string> = { normal: "bg-muted-foreground/50", ganho: "bg-sucesso", perdido: "bg-erro" };

// "Mover para": no celular não há arrastar; o lead troca de etapa por esta lista (Sheet de baixo),
// com alvos de 48 px. No desktop serve ao teclado (o botão do cartão abre a mesma lista).
export function MoverPara({
  aberto,
  aoMudarAberto,
  etapas,
  etapaAtualId,
  nomeDoLead,
  aoEscolher,
}: {
  aberto: boolean;
  aoMudarAberto: (aberto: boolean) => void;
  etapas: Etapa[];
  etapaAtualId: string;
  nomeDoLead: string;
  aoEscolher: (etapaId: string) => void;
}) {
  return (
    <Sheet open={aberto} onOpenChange={aoMudarAberto}>
      <SheetContent side="bottom" className="mx-auto max-h-[85dvh] max-w-lg pb-[max(1rem,env(safe-area-inset-bottom))]">
        <SheetHeader>
          <SheetTitle className="text-h3">Mover para</SheetTitle>
          <SheetDescription className="truncate">{nomeDoLead}</SheetDescription>
        </SheetHeader>
        <ul className="flex flex-col gap-1 overflow-y-auto px-2" role="list">
          {etapas.map((etapa) => {
            const atual = etapa.id === etapaAtualId;
            return (
              <li key={etapa.id}>
                <button
                  type="button"
                  disabled={atual}
                  aria-current={atual ? "true" : undefined}
                  onClick={() => {
                    aoMudarAberto(false);
                    aoEscolher(etapa.id);
                  }}
                  className={cn("flex min-h-12 w-full items-center gap-3 rounded-controle px-3 text-left text-sm font-medium transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none", atual && "bg-accent/60 text-muted-foreground")}
                >
                  <span className={cn("size-2.5 shrink-0 rounded-full", MARCA_DO_TIPO[etapa.tipo])} aria-hidden />
                  <span className="flex-1 truncate">{etapa.nome}</span>
                  {atual ? (
                    <span className="flex items-center gap-1 text-xs">
                      <Check className="size-4" aria-hidden /> atual
                    </span>
                  ) : etapa.tipo !== "normal" ? (
                    <span className="text-xs text-muted-foreground">{etapa.tipo === "ganho" ? "fecha como ganho" : "fecha como perdido"}</span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
