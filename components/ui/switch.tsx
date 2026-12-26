"use client"

import { Switch as SwitchPrimitive } from "@base-ui/react/switch"
import { cn } from "cn"

// 44×24 (sm 36×20); a área de toque cresce para 44 px pelo ::after. Polegar claro nos dois temas.
// Desligado, o trilho fica no texto de apoio (5,3:1 no claro; o polegar branco aparece em cima),
// e o foco usa o anel cheio do tema (foco-campo).
function Switch({
  className,
  size = "default",
  ...props
}: SwitchPrimitive.Root.Props & {
  size?: "sm" | "default"
}) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      data-size={size}
      className={cn(
        "peer group/switch relative inline-flex shrink-0 items-center rounded-pilula border border-transparent p-0.5 transition-colors duration-(--dur-2) ease-saida foco-campo after:absolute after:-inset-x-2 after:-inset-y-3 data-[size=sm]:after:-inset-y-3.5 aria-invalid:border-erro aria-invalid:ring-3 aria-invalid:ring-erro/20 data-checked:bg-primario data-unchecked:bg-texto-secundario data-disabled:cursor-not-allowed data-disabled:opacity-50 data-[size=default]:h-6 data-[size=default]:w-11 data-[size=sm]:h-5 data-[size=sm]:w-9 group-has-[:focus-visible]/field-label:border-transparent group-has-[:focus-visible]/field-label:ring-0",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none block rounded-pilula bg-superficie shadow-sm transition-transform duration-(--dur-2) ease-saida group-data-[size=default]/switch:size-5 group-data-[size=sm]/switch:size-4 group-data-[size=default]/switch:data-checked:translate-x-5 group-data-[size=sm]/switch:data-checked:translate-x-4 data-unchecked:translate-x-0 dark:bg-texto dark:data-checked:bg-sobre-primario"
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
