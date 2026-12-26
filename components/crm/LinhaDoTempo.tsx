import { ArrowRightLeft, Archive, History, Plus, StickyNote, UserRound, Workflow } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { LeadEvento } from "@/modulos/crm/dal";
import { dataHora, tempoRelativo } from "@/lib/utils/formatos";

const ICONE_DO_TIPO: Record<string, LucideIcon> = {
  criado: Plus,
  mudou_etapa: ArrowRightLeft,
  mudou_responsavel: UserRound,
  mudou_status: Archive,
  nota: StickyNote,
};

const QUEM: Record<LeadEvento["ator"], string> = { usuario: "", automacao: "pela automação", sistema: "pelo sistema" };

// Linha do tempo do lead (lead_evento, gravada pelo banco): o que aconteceu, quem e quando.
export function LinhaDoTempo({ eventos, agora }: { eventos: LeadEvento[]; agora: Date }) {
  if (eventos.length === 0) return <p className="text-sm text-muted-foreground">Nada registrado ainda.</p>;
  return (
    <ol className="relative space-y-4 border-l pl-5" aria-label="Linha do tempo">
      {eventos.map((ev) => {
        const Icone = ev.ator === "automacao" ? Workflow : (ICONE_DO_TIPO[ev.tipo] ?? History);
        const autor = ev.ator === "usuario" ? ev.autor?.nome : QUEM[ev.ator];
        return (
          <li key={ev.id} className="relative">
            <span className="absolute top-0.5 -left-[1.95rem] grid size-6 place-items-center rounded-full border bg-background text-muted-foreground" aria-hidden>
              <Icone className="size-3.5" />
            </span>
            <p className="text-sm break-words">{ev.descricao}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              <time dateTime={ev.criado_em} title={dataHora(ev.criado_em)}>
                {tempoRelativo(ev.criado_em, agora)}
              </time>
              {autor ? ` · ${autor}` : ""}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
