import { Icone } from "./Icone";
import { cn } from "@/lib/utils";

// Vazio com ação: ícone, título, uma frase e (opcional) o que fazer. `compacto` é a caixa clara do
// workspace do ecomflow ("All inbounds delivered"): ícone num quadrado branco à esquerda e o texto
// ao lado, dentro dos cartões (rounded-dentro); o padrão, centrado, serve as telas inteiras
// (rounded-cartao). O ícone vai num tile (rounded-tile, DESIGN.md §8.1). `tom="positivo"` pinta
// de verde-claro quando o vazio é boa notícia ("nada atrasado").
export function EstadoVazio({
  icone = "inbox",
  titulo,
  texto,
  acao,
  className,
  compacto = false,
  tom = "neutro",
}: {
  icone?: string;
  titulo: string;
  texto?: string;
  acao?: React.ReactNode;
  className?: string;
  compacto?: boolean;
  tom?: "neutro" | "positivo";
}) {
  const fundo = tom === "positivo" ? "border-destaque-suave-borda/70 bg-destaque-suave/60" : "border-borda bg-superficie-2/60";
  if (compacto) {
    return (
      <div className={cn("flex items-start gap-3 rounded-dentro border p-3.5", fundo, className)}>
        <span className="grid size-9 shrink-0 place-items-center rounded-tile border border-borda bg-superficie text-texto-secundario">
          <Icone nome={icone} className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-texto">{titulo}</p>
          {texto && <p className="mt-0.5 text-xs text-texto-secundario">{texto}</p>}
          {acao && <div className="mt-2">{acao}</div>}
        </div>
      </div>
    );
  }
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2 rounded-cartao border px-6 py-10 text-center", fundo, className)}>
      <span className="grid size-10 place-items-center rounded-tile border border-borda bg-superficie text-texto-secundario">
        <Icone nome={icone} className="size-5" />
      </span>
      <p className="font-medium text-texto">{titulo}</p>
      {texto && <p className="max-w-sm text-sm text-texto-secundario">{texto}</p>}
      {acao && <div className="mt-2">{acao}</div>}
    </div>
  );
}
