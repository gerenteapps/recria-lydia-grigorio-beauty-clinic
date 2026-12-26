import * as React from "react"
import { cn } from "cn"

// Estado vazio com ação: ícone Lucide, título, uma frase e o botão que resolve. O ícone vai num tile
// (--raio-tile, % do lado: sempre menor que o raio do cartão tracejado em volta, DESIGN.md §8.1).
// <EstadoVazio icone={<Inbox />} titulo="Nenhum lead ainda" descricao="…" acao={<Button>Criar lead</Button>} />
// `nivelDoTitulo` segue a página (padrão h3): numa tela cujo vazio vem logo depois do H1, use 2.
function EstadoVazio({
  className,
  icone,
  titulo,
  descricao,
  acao,
  tamanho = "default",
  nivelDoTitulo = 3,
  ...props
}: Omit<React.ComponentProps<"div">, "title"> & {
  icone?: React.ReactNode
  titulo: React.ReactNode
  descricao?: React.ReactNode
  acao?: React.ReactNode
  tamanho?: "default" | "sm"
  /** Nível do título na hierarquia da página (h2, h3 ou h4); o visual não muda. */
  nivelDoTitulo?: 2 | 3 | 4
}) {
  const Titulo = `h${nivelDoTitulo}` as const
  return (
    <div
      data-slot="estado-vazio"
      data-tamanho={tamanho}
      className={cn(
        "flex w-full flex-col items-center justify-center gap-3 rounded-[var(--raio-cartao)] border border-dashed border-borda-forte px-6 py-10 text-center sm:py-14 data-[tamanho=sm]:gap-2 data-[tamanho=sm]:py-6 data-[tamanho=sm]:sm:py-8",
        className
      )}
      {...props}
    >
      {icone && (
        <div
          aria-hidden="true"
          className="flex size-12 items-center justify-center rounded-[var(--raio-tile)] bg-superficie-2 text-texto-secundario group-data-[tamanho=sm]:size-10 [&_svg]:size-6"
        >
          {icone}
        </div>
      )}
      <div className="flex max-w-prose flex-col gap-1">
        <Titulo className="text-h3 text-balance">{titulo}</Titulo>
        {descricao && (
          <p className="text-corpo text-pretty text-texto-secundario">
            {descricao}
          </p>
        )}
      </div>
      {acao && (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
          {acao}
        </div>
      )}
    </div>
  )
}

export { EstadoVazio }
