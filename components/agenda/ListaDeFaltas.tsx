import Link from "@/components/ui/link";
import { CalendarX, X } from "lucide-react";
import { EstadoVazio } from "@/components/layout/EstadoVazio";
import { chaveDoDia, diaCivilNoFuso, formatarDataCurta, formatarHora } from "@/lib/agenda/fuso";
import type { Compromisso } from "@/lib/agenda/tipos";

// /agenda?faltas=1 · a lista que o "Faltas na agenda" do Início abre: quem faltou nos últimos 30
// dias, do mais recente ao mais antigo, cada um levando ao dia na agenda.
export function ListaDeFaltas({ faltas, fuso, dias }: { faltas: Compromisso[]; fuso: string; dias: number }) {
  return (
    <section aria-labelledby="titulo-faltas" className="respiro-cartao rounded-cartao border border-borda bg-superficie shadow-cartao">
      <header className="flex items-center justify-between gap-3">
        <h2 id="titulo-faltas" className="flex items-center gap-2 text-[15px] font-medium text-texto">
          <CalendarX className="size-4 text-texto-secundario" aria-hidden /> Faltas nos últimos {dias} dias
        </h2>
        <Link href="/agenda" aria-label="Fechar a lista de faltas" className="grid size-9 place-items-center rounded-controle text-texto-secundario hover:bg-superficie-2 hover:text-texto">
          <X className="size-4" aria-hidden />
        </Link>
      </header>
      {faltas.length === 0 ? (
        <EstadoVazio compacto tom="positivo" className="mt-3" icone="check" titulo="Ninguém faltou" texto={`Nenhum compromisso marcado como falta nos últimos ${dias} dias.`} />
      ) : (
        <ul className="mt-2 divide-y divide-borda">
          {faltas.map((c) => {
            const inicio = new Date(c.inicio_em);
            return (
              <li key={c.id}>
                <Link href={`/agenda?dia=${chaveDoDia(diaCivilNoFuso(inicio, fuso))}`} className="-mx-2 flex min-h-12 items-center gap-3 rounded-dentro px-2 py-2 transition-colors duration-(--dur-cor) hover:bg-superficie-2">
                  <span className="w-24 shrink-0 text-[13px] text-texto-secundario tabular-nums">
                    {formatarDataCurta(inicio, fuso)} · {formatarHora(inicio, fuso)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-texto">{c.titulo}</span>
                  <span className="inline-flex h-5 items-center rounded-selo bg-erro/10 px-2 text-[11px] font-medium text-erro-texto">Faltou</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
