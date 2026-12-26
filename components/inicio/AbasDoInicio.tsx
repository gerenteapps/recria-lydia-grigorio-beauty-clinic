"use client";

import { useOptimistic, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AbasDePeriodo } from "@/components/ui/abas-de-periodo";

// As abas Hoje · 7D · 30D · 90D do Início: um filtro (aria-pressed) que grava ?periodo= na URL e
// pede os números de novo ao servidor. A escolha aparece na hora (useOptimistic) e volta a seguir
// a URL quando a navegação termina; o componente não remonta, então o foco fica na aba.
export function AbasDoInicio({ periodo }: { periodo: string }) {
  const router = useRouter();
  const caminho = usePathname();
  const parametros = useSearchParams();
  const [pendente, iniciar] = useTransition();
  const [escolhido, escolher] = useOptimistic(periodo);
  return (
    <div aria-busy={pendente || undefined}>
      <AbasDePeriodo
        valor={escolhido}
        rotulo="Período dos números"
        aoMudar={(valor) => {
          const q = new URLSearchParams(parametros);
          q.set("periodo", valor);
          iniciar(() => {
            escolher(valor);
            router.replace(`${caminho}?${q.toString()}`, { scroll: false });
          });
        }}
      />
    </div>
  );
}
