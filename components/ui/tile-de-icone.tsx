import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// Tile de ícone (DESIGN.md §8.1, §9 e §11): quadrado de 40, 48 ou 58 px com o raio --raio-tile, em %
// do lado: 29 % no Studio (12, 14 e 17 px) e o do estilo no sistema gerado (reto 10 %,
// suave 25 %, arredondado 33 %, pílula 50 % = círculo), sempre menor que o raio do cartão em volta.
// Fundo claro e borda de 1 px; o ícone Lucide (traço 2, currentColor) vai como filho. O raio vai em
// valor arbitrário para um rounded-[…] no className de quem usa substituir (o cn só funde esses).
// tom: claro (padrão), verde (nó ativo da rota verde), marca (escuro, com o símbolo da marca),
// submarca (laranja do bloco da sub-marca, ícone branco) e kraft (rota tradicional).
// ativo: anel de 5 px (--anel-no; no kraft, --anel-no-kraft). Decorativo por padrão (aria-hidden);
// se o tile carregar sentido sozinho, passe aria-hidden={false} e um aria-label.
// As cores do Studio (floresta, sub-marca, kraft) caem nos tokens do tema quando não existem.
const tileDeIconeVariants = cva(
  "relative inline-grid shrink-0 place-items-center rounded-[var(--raio-tile)] border transition-[box-shadow,background-color,border-color,color] duration-(--dur-cartao) ease-encaixe [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      tom: {
        claro: "border-borda bg-superficie text-primario-texto shadow-no",
        verde: "border-destaque-suave-borda bg-destaque-suave text-primario-texto shadow-no",
        marca: "border-transparent bg-[var(--floresta,var(--texto))] text-[var(--sobre-marca,var(--fundo))]",
        submarca: "border-transparent bg-[var(--submarca-acento,var(--primario))] text-[var(--sobre-marca,var(--fundo))]",
        kraft: "border-[var(--rota-kraft-borda,var(--borda))] bg-[var(--kraft-6,var(--superficie))] text-[var(--kraft-4,var(--texto-secundario))]",
      },
      tamanho: {
        sm: "size-10 [&_svg:not([class*='size-'])]:size-4",
        md: "size-12 [&_svg:not([class*='size-'])]:size-5",
        lg: "size-[58px] [&_svg:not([class*='size-'])]:size-[22px]",
      },
      ativo: {
        true: "shadow-anel-no",
        false: "",
      },
    },
    compoundVariants: [{ tom: "kraft", ativo: true, className: "shadow-[var(--anel-no-kraft,var(--anel-no))]" }],
    defaultVariants: { tom: "claro", tamanho: "md", ativo: false },
  }
)

function TileDeIcone({
  className,
  tom,
  tamanho,
  ativo,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof tileDeIconeVariants>) {
  return (
    <span
      aria-hidden
      data-slot="tile-de-icone"
      data-ativo={ativo || undefined}
      className={cn(tileDeIconeVariants({ tom, tamanho, ativo }), className)}
      {...props}
    />
  )
}

export { TileDeIcone, tileDeIconeVariants }
