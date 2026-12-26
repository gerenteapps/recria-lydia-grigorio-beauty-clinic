import Link from "@/components/ui/link";
import { ArrowUpRight } from "lucide-react";
import { Marca } from "@/components/layout/Marca";
import { buttonVariants } from "@/components/ui/button";

// 404 em pt-BR: rota que não existe ou módulo desligado no recria.config.json (exigirModulo).
export default function NaoEncontrada() {
  return (
    <main data-tema="claro" className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-fundo px-4 text-center">
      <Marca tamanho="lg" />
      <p className="mt-4 text-[11px] font-medium tracking-[0.1em] text-primario-texto uppercase">Erro 404</p>
      <h1 className="font-titulos text-[30px] leading-tight font-light tracking-[-0.035em] text-texto">Página não encontrada</h1>
      <p className="max-w-sm text-sm text-texto-secundario">O endereço não existe ou este módulo não está ligado neste sistema.</p>
      <Link href="/" className={buttonVariants({ size: "sm", className: "mt-2 h-11 px-4" })}>
        Voltar ao Início <ArrowUpRight aria-hidden data-icon="inline-end" />
      </Link>
    </main>
  );
}
