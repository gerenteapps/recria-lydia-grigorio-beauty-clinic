import { urlDoStudio, seloLigado } from "@/lib/seguranca/site";
import { cn } from "@/lib/utils";

// "feito com Recr.ia": discreto, no pé do menu lateral e das telas públicas (plano Grátis; RECRIA_SELO=0 esconde).
export function Selo({ className }: { className?: string }) {
  if (!seloLigado()) return null;
  return (
    <p className={cn("text-center text-[11px] text-texto-secundario", className)}>
      <a href={urlDoStudio()} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-6 items-center rounded-sm underline-offset-4 transition-colors duration-(--dur-cor) hover:text-texto hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anel-foco">
        {/* um span só: dentro do inline-flex, o espaço do fim de "feito com " sumia ("feito comRecr.ia") */}
        <span>
          feito com <span className="font-medium">Recr.ia</span>
        </span>
      </a>
    </p>
  );
}
