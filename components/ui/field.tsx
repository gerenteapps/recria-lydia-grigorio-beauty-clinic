"use client"

import * as React from "react"
import { Field as FieldPrimitive } from "@base-ui/react/field"
import { Fieldset as FieldsetPrimitive } from "@base-ui/react/fieldset"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

import { Separator } from "@/components/ui/separator"

// Campo de formulário (Base UI Field): rótulo, controle, descrição e erro ligados por aria.
// Uso: <Field><FieldLabel>E-mail</FieldLabel><Input … /><FieldDescription>…</FieldDescription><FieldError>…</FieldError></Field>

function FieldSet({ className, ...props }: FieldsetPrimitive.Root.Props) {
  return (
    <FieldsetPrimitive.Root
      data-slot="field-set"
      className={cn(
        "flex flex-col gap-5 has-[>[data-slot=checkbox-group]]:gap-3 has-[>[data-slot=radio-group]]:gap-3",
        className
      )}
      {...props}
    />
  )
}

function FieldLegend({
  className,
  variant = "legend",
  ...props
}: FieldsetPrimitive.Legend.Props & { variant?: "legend" | "label" }) {
  return (
    <FieldsetPrimitive.Legend
      data-slot="field-legend"
      data-variant={variant}
      className={cn(
        "mb-2 font-medium data-[variant=label]:text-sm data-[variant=legend]:text-h3",
        className
      )}
      {...props}
    />
  )
}

function FieldGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="field-group"
      className={cn(
        "group/field-group @container/field-group flex w-full flex-col gap-5 data-[slot=checkbox-group]:gap-3 *:data-[slot=field-group]:gap-4",
        className
      )}
      {...props}
    />
  )
}

const fieldVariants = cva(
  "group/field flex w-full gap-2 data-[invalid]:text-erro",
  {
    variants: {
      orientation: {
        vertical: "flex-col *:w-full [&>.sr-only]:w-auto",
        horizontal:
          "flex-row items-center *:data-[slot=field-label]:flex-auto has-[>[data-slot=field-content]]:items-start has-[>[data-slot=field-content]]:*:data-[slot=field-label]:mt-px",
        responsive:
          "flex-col *:w-full [&>.sr-only]:w-auto @md/field-group:flex-row @md/field-group:items-center @md/field-group:*:w-auto @md/field-group:*:data-[slot=field-label]:flex-auto @md/field-group:has-[>[data-slot=field-content]]:items-start @md/field-group:has-[>[data-slot=field-content]]:*:data-[slot=field-label]:mt-px",
      },
    },
    defaultVariants: {
      orientation: "vertical",
    },
  }
)

function Field({
  className,
  orientation = "vertical",
  ...props
}: FieldPrimitive.Root.Props & VariantProps<typeof fieldVariants>) {
  return (
    <FieldPrimitive.Root
      data-slot="field"
      data-orientation={orientation}
      className={cn(fieldVariants({ orientation }), className)}
      {...props}
    />
  )
}

function FieldContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="field-content"
      className={cn(
        "group/field-content flex flex-1 flex-col gap-1 leading-snug",
        className
      )}
      {...props}
    />
  )
}

function FieldLabel({ className, ...props }: FieldPrimitive.Label.Props) {
  return (
    <FieldPrimitive.Label
      data-slot="field-label"
      className={cn(
        "flex w-fit items-center gap-2 text-sm leading-snug font-medium text-foreground select-none group-data-[disabled]/field:opacity-50",
        // Rótulo que envolve um Field inteiro vira cartão de escolha (rádio/caixa grande), um item de dentro
        // do formulário: rounded-dentro (DESIGN.md §8.1)
        "has-[>[data-slot=field]]:w-full has-[>[data-slot=field]]:flex-col has-[>[data-slot=field]]:rounded-dentro has-[>[data-slot=field]]:border has-[>[data-slot=field]]:border-borda-forte has-[>[data-slot=field]]:p-4 has-[>[data-slot=field]]:transition-colors has-[>[data-slot=field]]:duration-(--dur-1) has-[>[data-slot=field]]:hover:bg-superficie-2/60 has-[>[data-slot=field]]:has-data-checked:border-primario/40 has-[>[data-slot=field]]:has-data-checked:bg-primario/10",
        className
      )}
      {...props}
    />
  )
}

function FieldTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="field-label"
      className={cn(
        "flex w-fit items-center gap-2 text-sm leading-snug font-medium group-data-[disabled]/field:opacity-50",
        className
      )}
      {...props}
    />
  )
}

function FieldDescription({
  className,
  ...props
}: FieldPrimitive.Description.Props) {
  return (
    <FieldPrimitive.Description
      data-slot="field-description"
      className={cn(
        "text-sm leading-normal font-normal text-texto-secundario group-has-data-[orientation=horizontal]/field:text-balance",
        "nth-last-2:-mt-1 last:mt-0 [[data-variant=legend]+&]:-mt-1.5",
        "[&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-primario-texto",
        className
      )}
      {...props}
    />
  )
}

function FieldSeparator({
  children,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  children?: React.ReactNode
}) {
  return (
    <div
      data-slot="field-separator"
      data-content={!!children}
      className={cn(
        "relative -my-2 h-5 text-sm group-data-[variant=outline]/field-group:-mb-2",
        className
      )}
      {...props}
    >
      <Separator className="absolute inset-0 top-1/2" />
      {children && (
        <span
          className="relative mx-auto block w-fit bg-background px-2 text-texto-secundario"
          data-slot="field-separator-content"
        >
          {children}
        </span>
      )}
    </div>
  )
}

/**
 * Erro do campo. Sem `errors`, aparece quando o controle está inválido (validação nativa/Base UI).
 * Com `errors` (ex.: zod no servidor), aparece sempre e lista as mensagens.
 */
function FieldError({
  className,
  children,
  errors,
  match,
  ...props
}: FieldPrimitive.Error.Props & {
  errors?: Array<{ message?: string } | string | undefined>
}) {
  const mensagens = (errors ?? [])
    .map((e) => (typeof e === "string" ? e : e?.message))
    .filter((m): m is string => Boolean(m))
  const unicas = Array.from(new Set(mensagens))

  const conteudo =
    children ??
    (unicas.length === 0
      ? null
      : unicas.length === 1
        ? unicas[0]
        : (
            <ul className="ml-4 flex list-disc flex-col gap-1">
              {unicas.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          ))

  if (!conteudo) return null

  return (
    <FieldPrimitive.Error
      role="alert"
      data-slot="field-error"
      match={match ?? (errors ? true : undefined)}
      className={cn("text-sm font-normal text-erro", className)}
      {...props}
    >
      {conteudo}
    </FieldPrimitive.Error>
  )
}

export {
  Field,
  FieldLabel,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldContent,
  FieldTitle,
}
