"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

// Erro numa página da área logada: o shell continua de pé e a pessoa tenta de novo.
export default function ErroDaArea({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
      <h1 className="font-titulos text-[26px] leading-tight font-normal tracking-[-0.03em] text-texto">Algo deu errado</h1>
      <p className="text-sm text-texto-secundario">Não deu para carregar esta página agora. Se repetir, confira a conexão ou fale com quem administra.{error.digest ? ` Código: ${error.digest}.` : ""}</p>
      <Button type="button" size="sm" className="h-11 px-4" onClick={reset}>
        Tentar de novo
      </Button>
    </div>
  );
}
