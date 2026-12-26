import * as React from "react"
import Link from "@/components/ui/link"
import { cn } from "cn"
import { ArrowUpRight, MinusIcon, TrendingDownIcon, TrendingUpIcon } from "lucide-react"

import { Skeleton } from "@/components/ui/skeleton"
import { Sparkline } from "@/components/ui/sparkline"

// Cartão de KPI do workspace (o "AVG DAILY ORDERS · 30D" do ecomflow): branco, borda de 1 px,
// rótulo pequeno em caixa alta, número grande fino (300, algarismos tabulares), a variação contra
// o período anterior em verde ou vermelho e a sparkline embaixo. Formate o valor antes (ex.:
// "R$ 12.400"); aqui só se desenha. Com `href`, o cartão inteiro é o link.

const ICONE_DA_VARIACAO = {
  alta: TrendingUpIcon,
  baixa: TrendingDownIcon,
  neutra: MinusIcon,
} as const

const TOM_DA_VARIACAO = {
  sucesso: "text-sucesso",
  erro: "text-erro",
  neutro: "text-texto-secundario",
} as const

function CartaoKpi({
  className,
  rotulo,
  valor,
  detalhe,
  variacao,
  serie,
  rotuloDaSerie,
  icone,
  href,
  carregando = false,
  ...props
}: Omit<React.ComponentProps<"div">, "children"> & {
  rotulo: React.ReactNode
  valor: React.ReactNode
  /** Frase curta ao lado da variação ("vs. os 30 dias anteriores", "2 atrasadas"). */
  detalhe?: React.ReactNode
  /** Variação com direção (a seta) e tom (sucesso = verde, erro = vermelho). */
  variacao?: { texto: React.ReactNode; direcao?: keyof typeof ICONE_DA_VARIACAO; tom?: keyof typeof TOM_DA_VARIACAO }
  /** Série da sparkline (um ponto por dia ou hora do período). */
  serie?: readonly number[]
  /** O que a série mostra, para o leitor de tela. */
  rotuloDaSerie?: string
  /** Ícone no canto (sem ele, a seta ↗ quando há `href`). */
  icone?: React.ReactNode
  href?: string
  carregando?: boolean
}) {
  const IconeVariacao = ICONE_DA_VARIACAO[variacao?.direcao ?? "neutra"]
  const conteudo = (
    <>
      <div className="flex items-start justify-between gap-3">
        <span className="text-[11px] leading-snug font-medium tracking-[0.08em] text-texto-secundario uppercase">{rotulo}</span>
        {icone ? (
          <span aria-hidden="true" className="shrink-0 text-texto-secundario [&_svg]:size-4">
            {icone}
          </span>
        ) : href ? (
          <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-texto-secundario transition-transform duration-(--dur-link-cartao) ease-saida group-hover/kpi:translate-x-0.5 group-hover/kpi:-translate-y-0.5 motion-reduce:transition-none" />
        ) : null}
      </div>
      {carregando ? (
        <Skeleton className="h-9 w-28" aria-label="Carregando" />
      ) : (
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <span className="numero-kpi text-[24px] leading-none text-texto sm:text-[30px] xl:text-[32px]">{valor}</span>
          {variacao && (
            <span className={cn("inline-flex items-center gap-1 text-xs font-medium tabular-nums", TOM_DA_VARIACAO[variacao.tom ?? "neutro"])}>
              <IconeVariacao aria-hidden="true" className="size-3.5" />
              {variacao.texto}
            </span>
          )}
          {detalhe && <span className="text-xs text-texto-secundario">{detalhe}</span>}
        </div>
      )}
      {serie && serie.length > 1 && !carregando && (
        <Sparkline serie={serie} rotulo={rotuloDaSerie} className={cn("mt-auto h-8 sm:h-9", serie.every((v) => v === 0) && "text-borda-forte")} />
      )}
    </>
  )
  const classes = cn(
    "group/kpi respiro-cartao flex min-h-32 min-w-0 flex-col gap-3 rounded-[var(--raio-cartao)] border border-borda bg-superficie text-texto shadow-cartao sm:min-h-36",
    href && "transition-[border-color,box-shadow] duration-(--dur-cartao) ease-elevar hover:border-borda-forte hover:shadow-cartao-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-anel-foco",
    className
  )
  if (href) {
    return (
      <Link data-slot="cartao-kpi" href={href} className={classes}>
        {conteudo}
      </Link>
    )
  }
  return (
    <div data-slot="cartao-kpi" className={classes} {...props}>
      {conteudo}
    </div>
  )
}

export { CartaoKpi }
