import { Accordion as AccordionPrimitive } from "@base-ui/react/accordion"
import { cn } from "cn"
import { ChevronDownIcon } from "lucide-react"

// Acordeão do FAQ (DESIGN.md §11): cada pergunta é um <button> com aria-expanded e aria-controls
// (Base UI), pergunta de 19 px peso 400 e tracking −0.035em, chevron-down de 16 px que gira 180° e
// fica verde quando aberto, resposta de 16 px peso 300 em --texto-secundario (altura 1.75) e
// divisória de 1 px. variant="linhas" (o FAQ da página): linha sob todos os itens, inclusive o
// último; "padrao": sem a linha do último (acordeão dentro de uma caixa com borda).
function Accordion({
  className,
  variant = "padrao",
  ...props
}: AccordionPrimitive.Root.Props & { variant?: "padrao" | "linhas" }) {
  return (
    <AccordionPrimitive.Root
      data-slot="accordion"
      data-variant={variant}
      className={cn("group/accordion flex w-full flex-col", className)}
      {...props}
    />
  )
}

function AccordionItem({ className, ...props }: AccordionPrimitive.Item.Props) {
  return (
    <AccordionPrimitive.Item
      data-slot="accordion-item"
      className={cn("border-b border-borda group-data-[variant=padrao]/accordion:last:border-b-0", className)}
      {...props}
    />
  )
}

function AccordionTrigger({
  className,
  children,
  ...props
}: AccordionPrimitive.Trigger.Props) {
  return (
    <AccordionPrimitive.Header className="flex">
      <AccordionPrimitive.Trigger
        data-slot="accordion-trigger"
        className={cn(
          "group/accordion-trigger foco-campo relative flex min-h-[72px] flex-1 items-center justify-between gap-4 rounded-md py-5 text-left font-titulos text-[19px] leading-[1.3] font-normal tracking-[-0.035em] text-foreground transition-colors duration-(--dur-cor) hover:text-primario-texto aria-disabled:pointer-events-none aria-disabled:opacity-50",
          className
        )}
        {...props}
      >
        {children}
        <ChevronDownIcon
          aria-hidden="true"
          strokeWidth={2}
          className="pointer-events-none size-4 shrink-0 text-texto-secundario transition-[rotate,color] duration-(--dur-cabecalho) ease-quinta group-aria-expanded/accordion-trigger:rotate-180 group-aria-expanded/accordion-trigger:text-primario-texto"
        />
      </AccordionPrimitive.Trigger>
    </AccordionPrimitive.Header>
  )
}

function AccordionContent({
  className,
  children,
  ...props
}: AccordionPrimitive.Panel.Props) {
  return (
    <AccordionPrimitive.Panel
      data-slot="accordion-content"
      className="overflow-hidden text-sm data-open:animate-accordion-down data-closed:animate-accordion-up motion-reduce:animate-none"
      {...props}
    >
      <div
        className={cn(
          "h-(--accordion-panel-height) max-w-[62ch] pt-0 pb-6 text-base leading-[1.75] font-light tracking-[-0.01em] text-texto-secundario data-ending-style:h-0 data-starting-style:h-0 [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground [&_p:not(:last-child)]:mb-3",
          className
        )}
      >
        {children}
      </div>
    </AccordionPrimitive.Panel>
  )
}

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent }
