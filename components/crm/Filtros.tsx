"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Loader2, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import type { Funil } from "@/modulos/crm/dal";
import { cn } from "@/lib/utils";
import { CLASSE_CAMPO, comParametros, type PessoaDaEquipe } from "./campos";

const STATUS = [
  { valor: "", rotulo: "Abertos e fechados" },
  { valor: "ativo", rotulo: "Ativos" },
  { valor: "ganho", rotulo: "Ganhos" },
  { valor: "perdido", rotulo: "Perdidos" },
  { valor: "arquivado", rotulo: "Arquivados" },
  { valor: "todos", rotulo: "Todos" },
];

// Filtros do CRM na URL (?q=, ?resp=, ?status=, ?funil=): busca com espera de 300 ms, responsável,
// status (lista) e funil (kanban, quando há mais de um). A página do servidor lê e filtra.
export function Filtros({ equipe, funis, funilAtualId, mostrarStatus = false, usuarioId }: { equipe: PessoaDaEquipe[]; funis?: Funil[]; funilAtualId?: string; mostrarStatus?: boolean; usuarioId: string }) {
  const router = useRouter();
  const caminho = usePathname();
  const parametros = useSearchParams();
  const [pendente, iniciar] = useTransition();
  const [busca, setBusca] = useState(parametros.get("q") ?? "");
  const primeira = useRef(true);

  function ir(mudancas: Record<string, string | null>) {
    iniciar(() => router.replace(comParametros(caminho, parametros, { ...mudancas, lead: null }), { scroll: false }));
  }

  useEffect(() => {
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    const t = setTimeout(() => {
      if ((parametros.get("q") ?? "") !== busca.trim()) ir({ q: busca.trim() || null });
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só a digitação dispara
  }, [busca]);

  return (
    <div role="search" aria-busy={pendente || undefined} className="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      <div className="relative sm:w-72">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <label htmlFor="busca-crm" className="sr-only">
          Buscar por nome, telefone ou e-mail
        </label>
        <Input id="busca-crm" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome, telefone, e-mail" className="h-11 pl-9" />
        {pendente && <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden />}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex">
        {funis && funis.length > 1 && (
          <select aria-label="Funil" className={cn(CLASSE_CAMPO, "sm:w-48")} value={funilAtualId ?? ""} onChange={(e) => ir({ funil: e.target.value || null })}>
            {funis.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nome}
              </option>
            ))}
          </select>
        )}
        <select aria-label="Responsável" className={cn(CLASSE_CAMPO, "sm:w-48")} value={parametros.get("resp") ?? ""} onChange={(e) => ir({ resp: e.target.value || null })}>
          <option value="">Todos os responsáveis</option>
          <option value={usuarioId}>Só os meus</option>
          {equipe
            .filter((p) => p.id !== usuarioId)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
        </select>
        {mostrarStatus && (
          <select aria-label="Status" className={cn(CLASSE_CAMPO, "sm:w-44")} value={parametros.get("status") ?? ""} onChange={(e) => ir({ status: e.target.value || null })}>
            {STATUS.map((s) => (
              <option key={s.valor} value={s.valor}>
                {s.rotulo}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}
