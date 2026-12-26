import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// Selo de 24 px com raio --raio-selo (DESIGN.md §8.1): 5 px no Studio e o do estilo no sistema gerado
// (reto 3, suave 6, arredondado 10, pílula em pílula). Os raios do kit vão em valor arbitrário
// (rounded-[var(--raio-…)]): assim um rounded-* no className de quem usa vence (o cn funde os
// arbitrários e, no CSS, os utilitários com nome vêm depois deles).
// Semânticas em "tinta 15 % + o texto semântico" (--sucesso-texto, --aviso-texto, --erro-texto e
// --info-texto, no bloco compartilhado do globals.css: 5,2 a 5,7:1 sobre a tinta).
// demo: o selo "DEMO" dos mocks (11 px, 500, +0.1em, caixa alta por CSS; tinta verde sobre o verde
// suave, 4,7:1). categoria: o chip branco translúcido sobre foto ou prévia (11 px, +0.06em).
const badgeVariants = cva(
  "group/badge inline-flex h-6 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-[var(--raio-selo)] border border-transparent px-2.5 text-xs font-medium whitespace-nowrap transition-colors duration-(--dur-1) foco-campo has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-primario text-sobre-primario [a]:hover:bg-primario-hover",
        primario: "bg-destaque-suave text-primario-texto [a]:hover:bg-primario/15",
        secondary:
          "bg-superficie-2 text-foreground [a]:hover:bg-borda-forte",
        outline:
          "border-borda text-foreground [a]:hover:bg-superficie-2",
        sucesso: "bg-sucesso/15 text-sucesso-texto",
        aviso: "bg-aviso/15 text-aviso-texto",
        erro: "bg-erro/15 text-erro-texto",
        info: "bg-info/15 text-info-texto",
        destructive: "bg-erro/15 text-erro-texto [a]:hover:bg-erro/25",
        ghost:
          "text-texto-secundario hover:bg-superficie-2 hover:text-foreground",
        link: "text-primario-texto underline-offset-4 hover:underline",
        demo: "h-auto border-destaque-suave-borda bg-destaque-suave px-[7px] py-[3px] text-[11px] leading-[1.3] tracking-[0.1em] text-primario-texto uppercase",
        categoria: "h-auto border-borda/60 bg-superficie-vidro px-[11px] py-2 text-[11px] leading-none font-normal tracking-[0.06em] text-foreground uppercase backdrop-blur-md",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant }), className),
      },
      props
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  })
}

export { Badge, badgeVariants }
