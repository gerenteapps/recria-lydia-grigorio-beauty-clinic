"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { PanelLeft } from "lucide-react";
import { cn } from "@/lib/utils";

// Recolhe o menu lateral num trilho de ícones (e volta), como o ícone de painel do topo do
// workspace do ecomflow. Fica num cookie de 1 ano, lido pelo Shell. Rótulo fixo ("Menu lateral")
// com aria-expanded e aria-controls; nunca fica desabilitado, para o foco não cair no body.
export function RecolherMenu({ recolhido, className }: { recolhido: boolean; className?: string }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  return (
    <button
      type="button"
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-controle text-texto-secundario transition-colors duration-(--dur-cor) hover:bg-superficie-2 hover:text-texto focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-anel-foco",
        className,
      )}
      aria-label="Menu lateral"
      aria-expanded={!recolhido}
      aria-controls="menu-lateral"
      aria-busy={pendente || undefined}
      title={recolhido ? "Expandir o menu" : "Recolher o menu"}
      onClick={() => {
        if (pendente) return;
        iniciar(() => {
          document.cookie = `menu_recolhido=${recolhido ? "0" : "1"}; path=/; max-age=31536000; samesite=lax`;
          router.refresh();
        });
      }}
    >
      <PanelLeft className="size-4" aria-hidden />
    </button>
  );
}
