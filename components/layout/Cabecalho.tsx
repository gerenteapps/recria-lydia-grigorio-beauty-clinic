import { cn } from "@/lib/utils";

export interface Contador {
  rotulo: string;
  valor: number | string;
  /** Pinta o número quando ele pede atenção (atrasadas, em atraso). */
  tom?: "erro" | "aviso" | "sucesso";
}

const TOM: Record<NonNullable<Contador["tom"]>, string> = { erro: "text-erro", aviso: "text-aviso", sucesso: "text-sucesso" };

// Cabeçalho de módulo do workspace do ecomflow ("⊙ Orders / Manage your orders / frase"): a
// sobrancelha "• CRM" na tinta verde do tema (11 px, 0,1em, caixa alta por CSS, como o
// MiniSistema), o título (h1), a frase, as ações à direita, os
// contadores em linha ("Novo 2 · Contato 2 · …") e, embaixo, as abas do módulo. Empilha no celular.
export function Cabecalho({
  titulo,
  subtitulo,
  acoes,
  className,
  modulo,
  contadores,
  contadoresNoCelular = true,
  abas,
}: {
  titulo: string;
  subtitulo?: React.ReactNode;
  acoes?: React.ReactNode;
  className?: string;
  /** Nome do módulo na sobrancelha ("CRM", "Configurações"). */
  modulo?: string;
  contadores?: Contador[];
  /** `false` esconde os contadores abaixo de md (quando a tela já mostra as contagens, como as etapas do CRM). */
  contadoresNoCelular?: boolean;
  /** As abas do módulo (SubNav), logo abaixo do cabeçalho. */
  abas?: React.ReactNode;
}) {
  return (
    <div className={cn("mb-5 flex flex-col gap-4", className)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          {modulo && (
            <p className="mb-2 flex items-center gap-[9px] text-[11px] leading-snug font-medium tracking-[0.1em] text-primario-texto uppercase">
              <span aria-hidden className="size-1.5 rounded-full bg-primario" />
              {modulo}
            </p>
          )}
          <h1 className="font-titulos text-[26px] leading-tight font-normal tracking-[-0.03em] text-texto md:text-[28px]">{titulo}</h1>
          {subtitulo && <p className="mt-1 text-sm text-texto-secundario">{subtitulo}</p>}
        </div>
        {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
      </div>
      {contadores && contadores.length > 0 && (
        <ul aria-label="Resumo" className={cn("flex flex-wrap gap-2", !contadoresNoCelular && "max-md:hidden")}>
          {contadores.map((c) => (
            <li key={c.rotulo} className="inline-flex h-8 items-center gap-2 rounded-selo border border-borda bg-superficie px-3 text-[13px] text-texto-secundario">
              {c.rotulo}
              <span className={cn("font-medium text-texto tabular-nums", c.tom && TOM[c.tom])}>{c.valor}</span>
            </li>
          ))}
        </ul>
      )}
      {abas}
    </div>
  );
}
