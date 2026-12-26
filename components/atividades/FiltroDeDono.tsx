"use client";

import { useRouter } from "next/navigation";
import { Label } from "@/components/ui/label";
import type { Pessoa } from "@/lib/atividades/tipos";

// Filtro por dono da tarefa: Todos · Minhas · cada pessoa da equipe. Vai na URL (?dono=…)
// para o servidor filtrar e a lista continuar compartilhável.

export function FiltroDeDono({ valor, pessoas, className }: { valor: string; pessoas: Pessoa[]; className?: string }) {
  const router = useRouter();
  return (
    <div className={className}>
      <Label htmlFor="filtro-dono" className="sr-only">
        Filtrar por dono
      </Label>
      <select
        id="filtro-dono"
        value={valor}
        onChange={(e) => router.push(e.target.value === "todos" ? "/atividades" : `/atividades?dono=${e.target.value}`)}
        className="h-11 max-w-56 rounded-controle border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
      >
        <option value="todos">Todas as pessoas</option>
        <option value="eu">Minhas tarefas</option>
        {pessoas.map((p) => (
          <option key={p.id} value={p.id}>
            {p.nome}
          </option>
        ))}
      </select>
    </div>
  );
}
