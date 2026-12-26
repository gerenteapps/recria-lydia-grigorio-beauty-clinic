import { CircleCheck, CircleDashed, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

export type Situacao = "ok" | "falta" | "opcional";

const ESTILO: Record<Situacao, { classe: string; rotulo: string }> = {
  ok: { classe: "text-sucesso", rotulo: "configurada" },
  falta: { classe: "text-aviso", rotulo: "falta" },
  opcional: { classe: "text-muted-foreground", rotulo: "não usada" },
};

// Uma linha de estado de conexão: nome amigável, a variável (nunca o valor) e a situação.
export function EstadoDaVariavel({ nome, variavel, situacao, detalhe }: { nome: string; variavel: string; situacao: Situacao; detalhe?: string }) {
  const Icone = situacao === "ok" ? CircleCheck : situacao === "falta" ? TriangleAlert : CircleDashed;
  return (
    <li className="flex items-start gap-3 py-3">
      <Icone className={cn("mt-0.5 size-5 shrink-0", ESTILO[situacao].classe)} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{nome}</span>
        <span className="block font-mono text-xs break-all text-muted-foreground">{variavel}</span>
        {detalhe && <span className="mt-0.5 block text-xs text-muted-foreground">{detalhe}</span>}
      </span>
      <span className={cn("shrink-0 text-xs font-medium", ESTILO[situacao].classe)}>{ESTILO[situacao].rotulo}</span>
    </li>
  );
}
