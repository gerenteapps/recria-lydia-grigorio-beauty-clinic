import * as React from "react"
import Link from "@/components/ui/link"
import { ArrowUpRight } from "lucide-react"
import { cn } from "cn"

import { TileDeIcone } from "@/components/ui/tile-de-icone"

// Link-card (DESIGN.md §10 e §11): tile de ícone, título, subtítulo e a seta ↗. No hover a borda
// toma a cor de acento, o cartão sobe 2 px e a seta anda 2 px na diagonal (0,25 s); com movimento
// reduzido, só a borda muda. O cartão inteiro é o link (nome acessível = título + subtítulo).
// tamanho: "padrao" (rounded-cartao, 14 px no Studio, com o tile de 40 px em --raio-tile, menor que o
// cartão em todo estilo, DESIGN.md §8.1; o "Conheça o reCRIO ↗" do bloco da sub-marca) ou "atalho"
// (rounded-md, 11 px no Studio, ícone verde solto, título de 14 px e subtítulo de 12 px; os atalhos).
// acento: "verde" (padrão) ou "submarca" (laranja, borda #f1c7ab e sombra própria, só no bloco da
// sub-marca). externo: abre em outra aba com rel="noopener noreferrer".
type PropsDoLinkCard = Omit<React.ComponentProps<"a">, "href" | "children"> & {
  href: string
  titulo: React.ReactNode
  subtitulo?: React.ReactNode
  /** Ícone Lucide (ou o símbolo da marca) que vai no tile. */
  icone?: React.ReactNode
  /** Tom do tile; o padrão segue o acento (verde → claro, submarca → submarca). */
  tomDoTile?: React.ComponentProps<typeof TileDeIcone>["tom"]
  tamanho?: "padrao" | "atalho"
  acento?: "verde" | "submarca"
  externo?: boolean
}

function LinkCard({
  href,
  titulo,
  subtitulo,
  icone,
  tomDoTile,
  tamanho = "padrao",
  acento = "verde",
  externo = false,
  className,
  ...props
}: PropsDoLinkCard) {
  const classes = cn(
    "group/link-card foco-anel relative flex items-center gap-4 border bg-superficie-vidro text-left text-foreground transition-[translate,border-color,box-shadow] duration-(--dur-link-cartao) ease-saida motion-safe:[@media(hover:hover)]:hover:-translate-y-0.5",
    tamanho === "padrao" ? "rounded-[var(--raio-cartao)] py-3 pr-4 pl-3" : "rounded-md px-[18px] py-[22px]",
    acento === "verde"
      ? "border-borda hover:border-[var(--verde-marca,var(--primario))]"
      : "border-[var(--submarca-borda-link,var(--borda))] bg-superficie shadow-[var(--sombra-submarca,none)] hover:border-[var(--submarca-acento,var(--primario))]",
    className
  )
  const conteudo = (
    <>
      {tamanho === "padrao" ? (
        icone ? (
          <TileDeIcone tamanho="sm" tom={tomDoTile ?? (acento === "submarca" ? "submarca" : "claro")}>
            {icone}
          </TileDeIcone>
        ) : null
      ) : icone ? (
        <span aria-hidden className="grid size-6 shrink-0 place-items-center text-primario-texto [&_svg]:size-6 [&_svg]:stroke-[1.6]">
          {icone}
        </span>
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className={cn("leading-[1.25] font-normal tracking-[-0.02em]", tamanho === "padrao" ? "text-[15px]" : "text-sm font-medium tracking-normal")}>
          {titulo}
        </span>
        {subtitulo ? <span className="text-xs leading-[1.4] text-texto-secundario">{subtitulo}</span> : null}
      </span>
      <ArrowUpRight
        aria-hidden
        strokeWidth={2}
        className={cn(
          "size-4 shrink-0 transition-transform duration-(--dur-link-cartao) ease-saida motion-safe:group-hover/link-card:translate-x-0.5 motion-safe:group-hover/link-card:-translate-y-0.5",
          acento === "verde" ? "text-texto-secundario group-hover/link-card:text-primario-texto" : "text-[var(--submarca-tinta,var(--primario-texto))]"
        )}
      />
    </>
  )
  const ehExterno = externo || /^(https?:|mailto:|tel:)/.test(href)
  if (ehExterno) {
    return (
      <a data-slot="link-card" href={href} className={classes} {...(externo ? { target: "_blank", rel: "noopener noreferrer" } : {})} {...props}>
        {conteudo}
      </a>
    )
  }
  return (
    <Link data-slot="link-card" href={href} className={classes} {...props}>
      {conteudo}
    </Link>
  )
}

export { LinkCard }
