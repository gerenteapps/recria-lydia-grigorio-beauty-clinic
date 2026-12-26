import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react"
import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// Botões do DESIGN.md §11 (Studio) com o tema do usuário no sistema gerado. Raio do controle
// (--raio-controle: 9 px no Studio, o --raio do estilo no sistema gerado, DESIGN.md §8.1), 12 px entre
// o texto e a seta Lucide de 16 px, hover que sobe 3 px (só com
// ponteiro e sem redução de movimento) e foco em anel de 3 px a 5 px (foco-anel).
// Variantes:
//   default     primário: verde de ação no claro (#007b2a, hover #006b25, §13); menta no escuro local
//   menta       menta fixa (CTA sobre o floresta: herói, cabeçalho no topo)
//   outline     secundário: "claro com borda" no claro; vidro escuro com borda clara no escuro local
//   secondary   vidro discreto, sem subir (ações de apoio no app)
//   inverso     pílula clara sobre o escuro (o botão do cartão de destaque do mega menu)
//   pilula      pílula verde-escura do CTA da nav flutuante (#164c2e)
//               (inverso e pilula são pílula sempre: peças do cabeçalho do Studio; no sistema gerado,
//               o botão segue o estilo de canto, e só fica pílula quando o estilo é "pílula")
//   ghost       fantasma: sem fundo nem borda até o hover
//   link        link verde (tinta #007b2a), 13 px 500; ponha a seta ArrowUpRight no fim
//   link-neutro link na cor do texto que fica verde no hover (o "text-link" do doc)
//   brilho      degradê primário → acento
//   destructive ação destrutiva
// Tamanhos: sm 36 · default 48 (46 no celular) · lg 52 · nav 44 (CTA da navegação, 13 px) ·
// icon 44 · icon-sm 36 · icon-lg 52. Cores só por nome de token; nenhum hex aqui.
const LEVANTAR = "motion-safe:[@media(hover:hover)]:hover:-translate-y-[3px]"
const buttonVariants = cva(
  "group/button foco-anel relative inline-flex shrink-0 items-center justify-center gap-3 rounded-[var(--raio-controle)] border border-transparent bg-clip-padding text-sm leading-[1.2] font-medium whitespace-nowrap select-none transition-[color,background-color,border-color,box-shadow,translate,opacity,filter,border-radius] duration-(--dur-botao) ease-saida active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-erro aria-invalid:outline-erro [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: `border-primario bg-primario text-sobre-primario shadow-botao hover:border-primario-hover hover:bg-primario-hover hover:shadow-botao-hover dark:font-normal ${LEVANTAR}`,
        menta: `border-cta-escuro bg-cta-escuro font-normal text-sobre-cta-escuro hover:border-cta-escuro-hover hover:bg-cta-escuro-hover ${LEVANTAR}`,
        outline: `border-botao-secundario-borda bg-botao-secundario-fundo text-botao-secundario-texto shadow-botao-fantasma hover:border-borda-campo/60 aria-expanded:bg-superficie-2 dark:font-normal ${LEVANTAR}`,
        secondary: "border-borda bg-superficie-vidro text-foreground hover:bg-superficie aria-expanded:bg-superficie-2",
        inverso: `rounded-pilula bg-foreground text-background hover:bg-foreground/90 ${LEVANTAR}`,
        pilula: `rounded-pilula bg-cta-nav font-normal text-sobre-cta-nav hover:bg-cta-nav-hover ${LEVANTAR}`,
        ghost: "text-foreground hover:bg-superficie-2 aria-expanded:bg-superficie-2",
        link: "h-auto gap-2.5 border-0 px-0 text-[13px] text-primario-texto underline-offset-4 hover:underline",
        "link-neutro": "h-auto gap-2.5 border-0 px-0 text-[13px] text-foreground transition-colors duration-(--dur-cor) hover:text-primario-texto",
        brilho: `fundo-primario-degrade text-sobre-primario shadow-botao hover:shadow-botao-hover hover:brightness-105 ${LEVANTAR}`,
        destructive:
          "bg-erro/10 text-erro hover:bg-erro/20 focus-visible:outline-erro",
      },
      size: {
        sm: "h-9 gap-2 px-3 text-[13px] has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5 [&_svg:not([class*='size-'])]:size-3.5",
        default:
          "h-12 px-6 has-data-[icon=inline-end]:pr-5 has-data-[icon=inline-start]:pl-5 max-sm:h-[46px] max-sm:gap-[9px] max-sm:px-[18px] max-sm:text-[13px]",
        lg: "h-13 px-[22px] has-data-[icon=inline-end]:pr-5 has-data-[icon=inline-start]:pl-5 max-sm:h-[46px] max-sm:gap-[9px] max-sm:px-[18px] max-sm:text-[13px]",
        nav: "h-11 gap-3 px-[21px] text-[13px] [&_svg:not([class*='size-'])]:size-3.5",
        icon: "size-11",
        "icon-sm": "size-9 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-lg": "size-13 [&_svg:not([class*='size-'])]:size-5",
      },
    },
    compoundVariants: [
      // links não têm altura nem padding de botão
      {
        variant: ["link", "link-neutro"],
        className: "h-auto px-0 has-data-[icon=inline-end]:pr-0 has-data-[icon=inline-start]:pl-0 max-sm:h-auto max-sm:px-0",
      },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

// Com render de <Link>/<a>, o ButtonPrimitive do Base UI avisa que o elemento não é um <button>,
// e passar nativeButton={false} faria o link virar role="button". Por isso um render que não seja
// <button> desenha o próprio elemento com o visual do botão: continua link (semântica e teclado
// do navegador) e o aviso some do overlay do next dev.
type PropsDoBotao = ButtonPrimitive.Props & VariantProps<typeof buttonVariants>

function Button({
  className,
  variant = "default",
  size = "default",
  render,
  children,
  ...props
}: PropsDoBotao) {
  const classes = cn(buttonVariants({ variant, size, className: typeof className === "string" ? className : undefined }))
  if (isValidElement(render) && render.type !== "button") {
    const elemento = render as ReactElement<Record<string, unknown>>
    // Props que só fazem sentido no ButtonPrimitive não vão para o link.
    const { nativeButton: _nativo, focusableWhenDisabled: _focavel, disabled: _desligado, ...doLink } = props
    void _nativo
    void _focavel
    void _desligado
    return cloneElement(elemento, {
      ...doLink,
      "data-slot": "button",
      className: cn(classes, elemento.props.className as string | undefined),
      children: children ?? (elemento.props.children as ReactNode),
    })
  }
  return (
    <ButtonPrimitive data-slot="button" className={classes} render={render} {...props}>
      {children}
    </ButtonPrimitive>
  )
}

export { Button, buttonVariants }
