"use client"

import { Toggle as TogglePrimitive } from "@base-ui/react/toggle"
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// Chip / resposta rápida: 40 px (alvo mínimo do UX §7) com o raio --raio-chip (DESIGN.md §8.1):
// o do selo no sistema gerado (reto 3, suave 6, arredondado 10, pílula em pílula) e pílula no Studio.
// Selecionado = primário a 15 % + texto primário.
// Foco: o anel cheio do tema (foco-campo, 3:1 ou mais), nunca um anel translúcido.
// Num GrupoDeChips as setas do teclado andam entre os chips (Base UI ToggleGroup).
const chipVariants = cva(
  "group/chip inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[var(--raio-chip)] border border-borda-forte bg-superficie/60 font-medium whitespace-nowrap text-foreground foco-campo select-none transition-[color,background-color,border-color,box-shadow] duration-(--dur-2) ease-saida hover:bg-superficie-2 disabled:pointer-events-none disabled:opacity-50 data-pressed:border-primario/40 data-pressed:bg-primario/15 data-pressed:text-primario-texto [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      size: {
        default: "h-10 px-3.5 text-sm",
        sm: "h-8 px-3 text-[0.8125rem] [&_svg:not([class*='size-'])]:size-3.5",
      },
    },
    defaultVariants: {
      size: "default",
    },
  }
)

function Chip({
  className,
  size = "default",
  ...props
}: TogglePrimitive.Props & VariantProps<typeof chipVariants>) {
  return (
    <TogglePrimitive
      data-slot="chip"
      className={cn(chipVariants({ size, className }))}
      {...props}
    />
  )
}

function GrupoDeChips({ className, ...props }: ToggleGroupPrimitive.Props) {
  return (
    <ToggleGroupPrimitive
      data-slot="grupo-de-chips"
      className={cn("flex flex-wrap items-center gap-2", className)}
      {...props}
    />
  )
}

export { Chip, GrupoDeChips, chipVariants }
