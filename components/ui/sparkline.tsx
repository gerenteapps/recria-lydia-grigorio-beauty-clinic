import * as React from "react"
import { cn } from "cn"

// Sparkline do workspace (DESIGN.md §9: dados com a interface do produto): linha fina na cor do
// texto (currentColor; padrão o primário) com a área num degradê que some para baixo. A escala
// parte do zero (sem exagerar a variação). SVG puro: funciona em componente de servidor e de
// cliente. Decorativa por padrão; com `rotulo`, vira imagem com nome acessível.

const LARGURA = 100
const ALTURA = 32
const FOLGA = 2

function caminhos(serie: readonly number[]) {
  const pontos = serie.length === 1 ? [serie[0]!, serie[0]!] : serie
  const minimo = Math.min(0, ...pontos)
  const maximo = Math.max(...pontos)
  const faixa = maximo - minimo || 1
  const xy = pontos.map((v, i) => {
    const x = (i / (pontos.length - 1)) * LARGURA
    const y = ALTURA - FOLGA - ((v - minimo) / faixa) * (ALTURA - 2 * FOLGA)
    return `${x.toFixed(2)} ${y.toFixed(2)}`
  })
  const linha = `M ${xy.join(" L ")}`
  return { linha, area: `${linha} L ${LARGURA} ${ALTURA} L 0 ${ALTURA} Z` }
}

/** Id estável do degradê a partir dos dados (sem hook: serve servidor e cliente). */
function idDaSerie(serie: readonly number[]): string {
  let h = 5381
  for (const ch of serie.join(",")) h = ((h << 5) + h + ch.charCodeAt(0)) | 0
  return `sparkline-${(h >>> 0).toString(36)}-${serie.length}`
}

function Sparkline({
  serie,
  rotulo,
  className,
  ...props
}: Omit<React.ComponentProps<"svg">, "children"> & {
  serie: readonly number[]
  /** Nome acessível (ex.: "Receita por dia nos últimos 30 dias"); sem ele, aria-hidden. */
  rotulo?: string
}) {
  if (serie.length === 0) return null
  const { linha, area } = caminhos(serie)
  const id = idDaSerie(serie)
  return (
    <svg
      data-slot="sparkline"
      viewBox={`0 0 ${LARGURA} ${ALTURA}`}
      preserveAspectRatio="none"
      role={rotulo ? "img" : undefined}
      aria-label={rotulo}
      aria-hidden={rotulo ? undefined : true}
      focusable="false"
      className={cn("block h-8 w-full overflow-visible text-primario", className)}
      {...props}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.16" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path d={linha} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export { Sparkline }
