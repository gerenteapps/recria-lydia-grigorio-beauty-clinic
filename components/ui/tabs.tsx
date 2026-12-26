"use client"

import { Tabs as TabsPrimitive } from "@base-ui/react/tabs"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

function Tabs({
  className,
  orientation = "horizontal",
  ...props
}: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      className={cn(
        "group/tabs flex gap-3 data-horizontal:flex-col",
        className
      )}
      {...props}
    />
  )
}

// default: trilho de 44 px com a aba ativa em relevo; line: só o sublinhado primário;
// cantos (DESIGN.md §8.1): o trilho tem o raio do controle e a aba ativa é concêntrica com ele
// (controle − 4 px de respiro; no segmento, − 2 px de respiro − 1 px de borda), com mínimo de 2 px;
// segmento: controle segmentado compacto de 36 px (o "Hoje · 7D · 30D · 90D" do workspace, §11),
// com borda de 1 px e a aba ativa branca com sombra de nó.
const tabsListVariants = cva(
  "group/tabs-list inline-flex w-fit max-w-full items-center justify-center overflow-x-auto rounded-[var(--raio-controle)] p-1 text-texto-secundario group-data-horizontal/tabs:h-11 group-data-vertical/tabs:h-fit group-data-vertical/tabs:flex-col data-[variant=line]:h-auto data-[variant=line]:rounded-none data-[variant=line]:p-0 data-[variant=segmento]:gap-0.5 data-[variant=segmento]:border data-[variant=segmento]:border-borda data-[variant=segmento]:p-0.5 group-data-horizontal/tabs:data-[variant=segmento]:h-9",
  {
    variants: {
      variant: {
        default: "bg-superficie-2",
        line: "gap-1 bg-transparent",
        segmento: "bg-superficie-2",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function TabsList({
  className,
  variant = "default",
  ...props
}: TabsPrimitive.List.Props & VariantProps<typeof tabsListVariants>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-variant={variant}
      className={cn(tabsListVariants({ variant }), className)}
      {...props}
    />
  )
}

function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        "foco-campo relative inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-[max(2px,calc(var(--raio-controle)-4px))] border border-transparent px-3.5 py-1.5 text-sm font-medium whitespace-nowrap text-texto-secundario transition-[color,background-color,box-shadow] duration-(--dur-cor) ease-saida group-data-vertical/tabs:w-full group-data-vertical/tabs:justify-start hover:text-foreground disabled:pointer-events-none disabled:opacity-50 has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        "data-active:bg-superficie data-active:text-foreground group-data-[variant=default]/tabs-list:data-active:shadow-sm",
        "group-data-[variant=segmento]/tabs-list:rounded-[max(2px,calc(var(--raio-controle)-3px))] group-data-[variant=segmento]/tabs-list:min-h-8 max-sm:group-data-[variant=segmento]/tabs-list:min-h-11 group-data-[variant=segmento]/tabs-list:px-3 group-data-[variant=segmento]/tabs-list:text-[13px] group-data-[variant=segmento]/tabs-list:data-active:border-borda group-data-[variant=segmento]/tabs-list:data-active:shadow-no",
        "group-data-[variant=line]/tabs-list:min-h-11 group-data-[variant=line]/tabs-list:rounded-none group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-active:bg-transparent group-data-[variant=line]/tabs-list:data-active:shadow-none",
        "after:absolute after:bg-primario after:opacity-0 after:transition-opacity after:duration-(--dur-2) group-data-horizontal/tabs:after:inset-x-0 group-data-horizontal/tabs:after:-bottom-px group-data-horizontal/tabs:after:h-0.5 group-data-vertical/tabs:after:inset-y-0 group-data-vertical/tabs:after:-right-1 group-data-vertical/tabs:after:w-0.5 group-data-[variant=line]/tabs-list:data-active:after:opacity-100",
        className
      )}
      {...props}
    />
  )
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn("foco-campo flex-1 rounded-[var(--raio-sm)] text-sm", className)}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants }
