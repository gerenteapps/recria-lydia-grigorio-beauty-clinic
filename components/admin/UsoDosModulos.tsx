import Link from "@/components/ui/link";
import { ArrowRight, LayoutDashboard } from "lucide-react";
import { EstadoVazio } from "@/components/layout/EstadoVazio";
import { Icone } from "@/components/layout/Icone";
import type { LinhaDoModulo } from "@/lib/admin/metricas";
import { cn } from "@/lib/utils";

const TOM = { erro: "text-erro", sucesso: "text-sucesso" } as const;

// "Uso dos módulos" da Administração: uma linha por módulo ligado, com os números do período em
// pílulas (como os contadores do Cabeçalho) e o link para o módulo. Números "agora" não dependem
// do período (abertos, atrasadas, MRR).
export function UsoDosModulos({ linhas, rotuloDoPeriodo }: { linhas: LinhaDoModulo[]; rotuloDoPeriodo: string }) {
  return (
    <section aria-labelledby="titulo-uso" className="respiro-cartao rounded-cartao border border-borda bg-superficie shadow-cartao">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id="titulo-uso" className="flex items-center gap-2 text-[15px] font-medium text-texto">
          <LayoutDashboard className="size-4 text-texto-secundario" aria-hidden /> Uso dos módulos
        </h2>
        <p className="text-xs text-texto-secundario">Período: {rotuloDoPeriodo}. &ldquo;Agora&rdquo; é o estado atual.</p>
      </header>
      {linhas.length === 0 ? (
        <EstadoVazio compacto className="mt-3" icone="layout-dashboard" titulo="Nenhum módulo ligado" texto="Ligue módulos pela Recr.ia para ver o uso aqui." />
      ) : (
        <ul className="mt-3 divide-y divide-borda">
          {linhas.map((l) => (
            <li key={l.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
              <Link href={l.href} className="group inline-flex min-h-8 w-40 shrink-0 items-center gap-2 rounded-sm text-sm font-medium text-texto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anel-foco">
                <Icone nome={l.icone} className="size-4 text-texto-secundario" />
                {l.nome}
                <ArrowRight className="size-3.5 text-texto-secundario opacity-0 transition-opacity duration-(--dur-cor) group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden />
              </Link>
              <ul aria-label={`Números de ${l.nome}`} className="flex flex-wrap gap-2">
                {l.numeros.map((x) => (
                  <li key={x.rotulo} className="inline-flex h-8 items-center gap-2 rounded-selo border border-borda bg-superficie px-3 text-[13px] text-texto-secundario">
                    {x.rotulo}
                    <span className={cn("font-medium text-texto tabular-nums", x.tom && TOM[x.tom])}>{x.valor}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
