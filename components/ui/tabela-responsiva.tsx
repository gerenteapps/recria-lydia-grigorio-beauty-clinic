import * as React from "react"
import { cn } from "cn"

import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

// Tabela que vira lista de cartões no celular (< md), sem JavaScript: as duas versões existem no
// DOM e o CSS mostra uma. A coluna `principal` é o título do cartão; `ocultarNoCelular` tira a
// coluna do cartão. Estados: carregando (esqueletos), vazio (texto ou o que vier em `vazio`).

export type ColunaDaTabela<T> = {
  /** Chave do objeto da linha (usada quando não há `render`) e `key` do React. */
  chave: string
  titulo: React.ReactNode
  render?: (linha: T) => React.ReactNode
  alinhar?: "esquerda" | "centro" | "direita"
  /** Vira o título do cartão no celular. */
  principal?: boolean
  ocultarNoCelular?: boolean
  className?: string
}

const ALINHAMENTO = {
  esquerda: "text-left",
  centro: "text-center",
  direita: "text-right",
} as const

function valorDaCelula<T>(linha: T, coluna: ColunaDaTabela<T>): React.ReactNode {
  if (coluna.render) return coluna.render(linha)
  const bruto = (linha as Record<string, unknown>)[coluna.chave]
  if (bruto === null || bruto === undefined) return ""
  if (typeof bruto === "string" || typeof bruto === "number") return bruto
  return String(bruto)
}

function TabelaResponsiva<T>({
  colunas,
  linhas,
  chaveDaLinha,
  vazio,
  carregando = false,
  legenda,
  aoClicarNaLinha,
  className,
}: {
  colunas: ColunaDaTabela<T>[]
  linhas: T[]
  chaveDaLinha: (linha: T, indice: number) => React.Key
  vazio?: React.ReactNode
  carregando?: boolean
  /** Legenda acessível da tabela (sr-only por padrão nos cartões). */
  legenda?: React.ReactNode
  aoClicarNaLinha?: (linha: T) => void
  className?: string
}) {
  const principal = colunas.find((c) => c.principal) ?? colunas[0]
  const secundarias = colunas.filter(
    (c) => c !== principal && !c.ocultarNoCelular
  )
  const clicavel = Boolean(aoClicarNaLinha)

  if (carregando) {
    return (
      <div
        data-slot="tabela-responsiva"
        aria-busy="true"
        className={cn("flex flex-col gap-3", className)}
      >
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-16 w-full rounded-cartao md:h-11" />
        ))}
      </div>
    )
  }

  if (linhas.length === 0) {
    return (
      <div data-slot="tabela-responsiva" className={className}>
        {vazio ?? (
          <p className="rounded-cartao border border-dashed border-borda-forte p-6 text-center text-corpo text-texto-secundario">
            Nada por aqui ainda.
          </p>
        )}
      </div>
    )
  }

  return (
    <div data-slot="tabela-responsiva" className={className}>
      {/* ≥ md: tabela (e sempre na impressão, que tem a largura de um celular deitado) */}
      <div className="hidden md:block print:block">
        <Table>
          {legenda && <TableCaption className="sr-only">{legenda}</TableCaption>}
          <TableHeader>
            <TableRow>
              {colunas.map((c) => (
                <TableHead
                  key={c.chave}
                  className={cn(ALINHAMENTO[c.alinhar ?? "esquerda"], c.className)}
                >
                  {c.titulo}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {linhas.map((linha, i) => (
              <TableRow
                key={chaveDaLinha(linha, i)}
                onClick={clicavel ? () => aoClicarNaLinha?.(linha) : undefined}
                className={cn(clicavel && "cursor-pointer")}
              >
                {colunas.map((c) => (
                  <TableCell
                    key={c.chave}
                    className={cn(ALINHAMENTO[c.alinhar ?? "esquerda"], c.className)}
                  >
                    {valorDaCelula(linha, c)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* < md: cartões */}
      <ul className="flex flex-col gap-3 md:hidden print:hidden" aria-label={typeof legenda === "string" ? legenda : undefined}>
        {linhas.map((linha, i) => (
          <li
            key={chaveDaLinha(linha, i)}
            onClick={clicavel ? () => aoClicarNaLinha?.(linha) : undefined}
            className={cn(
              "respiro-cartao flex flex-col gap-2 rounded-cartao bg-card text-sm shadow-cartao ring-1 ring-borda",
              clicavel && "cursor-pointer transition-colors duration-(--dur-1) hover:bg-superficie-2/60"
            )}
          >
            {principal && (
              <div className="font-titulos text-base font-semibold tracking-[-0.015em]">
                {valorDaCelula(linha, principal)}
              </div>
            )}
            {secundarias.length > 0 && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                {secundarias.map((c) => (
                  <React.Fragment key={c.chave}>
                    <dt className="text-rotulo self-center text-texto-secundario">{c.titulo}</dt>
                    <dd className={cn("min-w-0 text-pequeno", c.alinhar === "direita" && "text-right")}>
                      {valorDaCelula(linha, c)}
                    </dd>
                  </React.Fragment>
                ))}
              </dl>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

export { TabelaResponsiva }
