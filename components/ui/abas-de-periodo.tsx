"use client"

import { Toggle as TogglePrimitive } from "@base-ui/react/toggle"
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group"
import { cn } from "cn"

// Abas de período em segmento (DESIGN.md §11): "Hoje · 7D · 30D · 90D" do workspace. É um filtro,
// não navegação: grupo de botões com aria-pressed (Base UI ToggleGroup), setas do teclado andam
// entre as opções e uma opção fica sempre escolhida (clicar na escolhida não a desmarca). A opção
// "ao vivo" ganha o ponto verde da marca. Controlado (valor + aoMudar) ou não (padrao).
export type Periodo = { valor: string; rotulo: string; aoVivo?: boolean }

export const PERIODOS_PADRAO: readonly Periodo[] = [
  { valor: "hoje", rotulo: "Hoje", aoVivo: true },
  { valor: "7d", rotulo: "7D" },
  { valor: "30d", rotulo: "30D" },
  { valor: "90d", rotulo: "90D" },
]

function AbasDePeriodo({
  periodos = PERIODOS_PADRAO,
  valor,
  padrao,
  aoMudar,
  rotulo = "Período",
  tamanho = "padrao",
  className,
}: {
  periodos?: readonly Periodo[]
  /** Período escolhido (controlado). */
  valor?: string
  /** Período inicial (não controlado); sem ele, o primeiro. */
  padrao?: string
  aoMudar?: (valor: string) => void
  /** Nome acessível do grupo. */
  rotulo?: string
  /** padrao: 36 px; compacto: 28 px (mocks e prévias, não para toque). */
  tamanho?: "padrao" | "compacto"
  className?: string
}) {
  const controlado = valor !== undefined
  return (
    <ToggleGroupPrimitive
      data-slot="abas-de-periodo"
      data-tamanho={tamanho}
      aria-label={rotulo}
      {...(controlado ? { value: [valor] } : { defaultValue: [padrao ?? periodos[0]?.valor ?? ""] })}
      onValueChange={(v: string[], detalhes) => {
        const escolhido = v[0]
        // a escolhida não se desmarca: cancela a mudança que esvaziaria a seleção
        if (!escolhido) return detalhes.cancel()
        aoMudar?.(escolhido)
      }}
      className={cn(
        "group/periodo inline-flex w-fit items-center gap-0.5 rounded-[var(--raio-controle)] border border-borda bg-superficie-2 p-0.5",
        className
      )}
    >
      {periodos.map((p) => (
        <TogglePrimitive
          key={p.valor}
          value={p.valor}
          data-slot="periodo"
          className="foco-campo inline-flex h-8 items-center gap-1.5 max-sm:group-data-[tamanho=padrao]/periodo:h-11 max-sm:group-data-[tamanho=padrao]/periodo:px-3.5 rounded-[max(2px,calc(var(--raio-controle)-3px))] border border-transparent px-3 text-[13px] font-medium whitespace-nowrap text-texto-secundario tabular-nums transition-[color,background-color,border-color,box-shadow] duration-(--dur-cor) ease-saida select-none hover:text-foreground data-pressed:border-borda data-pressed:bg-superficie data-pressed:text-foreground data-pressed:shadow-no group-data-[tamanho=compacto]/periodo:h-6 group-data-[tamanho=compacto]/periodo:px-2 group-data-[tamanho=compacto]/periodo:text-[11px]"
        >
          {p.aoVivo ? <span aria-hidden className="size-1.5 rounded-full bg-sucesso-cheio" /> : null}
          {p.rotulo}
        </TogglePrimitive>
      ))}
    </ToggleGroupPrimitive>
  )
}

export { AbasDePeriodo }
