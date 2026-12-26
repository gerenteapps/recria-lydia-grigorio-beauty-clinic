import * as React from "react"
import { cn } from "cn"

// Cartão do DESIGN.md §11: fundo branco, borda de 1 px (--borda, #cfdfd1 no Studio), raio de 14 px
// (rounded-cartao; no sistema gerado, --raio + 6) e a sombra longa --sombra-cartao. Respiro =
// --respiro-cartao (o --espaco; no arredondado e na pílula, 2 e 4 px a mais, DESIGN.md §8.1), +0,25 rem
// a partir de sm. O que vai dentro usa rounded-dentro (linhas, blocos, avisos) ou rounded-tile.
// tom: "padrao" (superfície), "vidro" (branco a 87 %, o bento sobre a textura do fundo), "destaque"
// (verde suave #e5f2df com borda #bfd8b5, o cartão de destaque do bento) e "tingido" (um toque do
// brilho do primário). interativo: no hover sobe 5 px e troca para --sombra-cartao-hover (0,42 s,
// --ease-elevar), só com ponteiro e sem redução de movimento. Use em cartão clicável ou de vitrine,
// nunca em cartão de conteúdo parado do app.
function Card({
  className,
  size = "default",
  tom = "padrao",
  interativo = false,
  ...props
}: React.ComponentProps<"div"> & {
  size?: "default" | "sm"
  tom?: "padrao" | "vidro" | "destaque" | "tingido"
  interativo?: boolean
}) {
  return (
    <div
      data-slot="card"
      data-size={size}
      data-tom={tom}
      data-interativo={interativo || undefined}
      className={cn(
        "group/card flex flex-col gap-(--card-spacing) overflow-hidden rounded-[var(--raio-cartao)] border border-borda bg-card py-(--card-spacing) text-sm text-card-foreground shadow-cartao [--card-spacing:var(--respiro-cartao)] sm:[--card-spacing:calc(var(--respiro-cartao)+0.25rem)] has-data-[slot=card-footer]:pb-0 has-[>img:first-child]:pt-0 data-[size=sm]:[--card-spacing:--spacing(3)] data-[size=sm]:has-data-[slot=card-footer]:pb-0",
        "data-[tom=vidro]:bg-superficie-vidro data-[tom=destaque]:border-destaque-suave-borda data-[tom=destaque]:bg-destaque-suave data-[tom=tingido]:bg-[color-mix(in_oklch,var(--primario-brilho)_55%,var(--superficie))] dark:data-[tom=tingido]:bg-[color-mix(in_oklch,var(--primario-brilho)_10%,var(--superficie))]",
        "data-interativo:transition-[translate,box-shadow,border-color] data-interativo:duration-(--dur-cartao) data-interativo:ease-elevar motion-safe:[@media(hover:hover)]:data-interativo:hover:-translate-y-[5px] [@media(hover:hover)]:data-interativo:hover:shadow-cartao-hover",
        "*:[img:first-child]:rounded-t-cartao *:[img:last-child]:rounded-b-cartao",
        className
      )}
      {...props}
    />
  )
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        "group/card-header @container/card-header grid auto-rows-min items-start gap-1 rounded-t-cartao px-(--card-spacing) has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto] [.border-b]:pb-(--card-spacing)",
        className
      )}
      {...props}
    />
  )
}

function CardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-title"
      className={cn(
        "text-h3 text-balance group-data-[size=sm]/card:font-titulos group-data-[size=sm]/card:text-base",
        className
      )}
      {...props}
    />
  )
}

function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-description"
      className={cn("text-sm text-texto-secundario", className)}
      {...props}
    />
  )
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn(
        "col-start-2 row-span-2 row-start-1 self-start justify-self-end",
        className
      )}
      {...props}
    />
  )
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-content"
      className={cn("px-(--card-spacing)", className)}
      {...props}
    />
  )
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={cn(
        "flex items-center gap-2 rounded-b-cartao border-t border-borda bg-superficie-2/60 p-(--card-spacing)",
        className
      )}
      {...props}
    />
  )
}

export {
  Card,
  CardHeader,
  CardFooter,
  CardTitle,
  CardAction,
  CardDescription,
  CardContent,
}
