import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "cn"

// Campo de 48 px (DESIGN.md §11), raio do botão, fundo da superfície e borda --borda-campo (3:1 com
// o fundo, WCAG 1.4.11). 16 px no celular (o iOS não dá zoom) e 15 px a partir de md. Foco no anel
// de 3 px (--anel-foco) colado ao campo (foco-campo); inválido em --erro.
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "foco-campo h-12 w-full min-w-0 rounded-[var(--raio-controle)] border border-input bg-superficie px-4 py-2 text-base text-foreground transition-[border-color,box-shadow,background-color] duration-(--dur-cor) file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-texto-secundario hover:border-texto-secundario focus-visible:border-primario-texto disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-erro aria-invalid:outline-erro md:text-[15px] dark:bg-superficie-2/60",
        className
      )}
      {...props}
    />
  )
}

export { Input }
