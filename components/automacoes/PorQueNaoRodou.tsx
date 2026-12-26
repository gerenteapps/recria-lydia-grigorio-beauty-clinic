import { diaEHoraSp } from "@/lib/automacoes/renderizar";
import type { MotivoDoDescarte } from "@/lib/automacoes/tipos";
import type { DescarteDoHistorico } from "@/modulos/automacoes/tipos";

// "Por que não rodou": o gatilho aconteceu, mas uma barreira segurou (a primeira que
// barrou fica registrada por 14 dias).

const MOTIVO: Record<MotivoDoDescarte, string> = {
  condicoes: "O lead não passou nas condições.",
  intervalo_minimo: "Já tinha rodado há pouco para este lead (intervalo mínimo).",
  ja_em_andamento: "O lead já estava no meio desta automação.",
  cadeia: "Automações demais em cadeia (3 seguidas): parou para não entrar em laço.",
  propria: "A mudança foi feita por esta mesma automação.",
  limite_lead: "O lead passou de 20 automações na última hora.",
  limite_regra: "A automação passou do limite por hora e foi pausada.",
  atrasado: "O aviso ficou mais de 6 horas na fila e perdeu a hora.",
};

export function PorQueNaoRodou({ descartes }: { descartes: DescarteDoHistorico[] }) {
  if (descartes.length === 0) return null;
  return (
    <section aria-labelledby="titulo-por-que" className="flex flex-col gap-2">
      <h2 id="titulo-por-que" className="font-titulos text-h3">
        Por que não rodou
      </h2>
      <ul className="flex flex-col gap-1">
        {descartes.map((d) => (
          <li key={d.id} className="flex flex-col gap-0.5 rounded-dentro border p-3 text-sm sm:flex-row sm:items-center sm:gap-3">
            <span className="font-medium">{d.lead_nome}</span>
            <span className="text-muted-foreground">{MOTIVO[d.motivo] ?? d.motivo}</span>
            <span className="text-pequeno text-muted-foreground sm:ml-auto">{diaEHoraSp(d.criado_em)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
