"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { LeadResumo } from "@/lib/agenda/tipos";

// Campo de busca de lead (nome ou telefone) com lista de resultados; o lead escolhido vira
// um chip com "remover". Quem busca é uma Server Action passada por `buscar` — a Agenda e
// as Atividades usam o mesmo campo com a ação do próprio módulo.

export function BuscaDeLead({
  valor,
  aoEscolher,
  buscar,
  rotulo = "Lead",
  className,
}: {
  valor: LeadResumo | null;
  aoEscolher: (lead: LeadResumo | null) => void;
  buscar: (termo: string) => Promise<LeadResumo[]>;
  rotulo?: string;
  className?: string;
}) {
  const id = useId();
  const [termo, setTermo] = useState("");
  const [resultados, setResultados] = useState<LeadResumo[]>([]);
  const [buscando, setBuscando] = useState(false);
  const ultimaBusca = useRef(0);

  function aoDigitar(valor: string) {
    setTermo(valor);
    if (!valor.trim()) {
      ultimaBusca.current++; // invalida uma busca em voo
      setResultados([]);
      setBuscando(false);
    }
  }

  // Busca com atraso de 250 ms; só a última resposta vale (marca)
  useEffect(() => {
    const t = termo.trim();
    if (t.length < 1) return;
    const marca = ++ultimaBusca.current;
    const timer = setTimeout(async () => {
      setBuscando(true);
      try {
        const r = await buscar(t);
        if (marca === ultimaBusca.current) setResultados(r);
      } catch {
        if (marca === ultimaBusca.current) setResultados([]);
      } finally {
        if (marca === ultimaBusca.current) setBuscando(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [termo, buscar]);

  if (valor) {
    return (
      <div className={cn("flex flex-col gap-1.5", className)}>
        <span className="text-sm font-medium">{rotulo}</span>
        <div className="flex h-11 items-center justify-between gap-2 rounded-controle border border-input px-3 text-sm dark:bg-input/30">
          <span className="truncate">
            {valor.nome}
            {valor.telefone ? <span className="text-muted-foreground"> · {valor.telefone}</span> : null}
          </span>
          <Button type="button" variant="ghost" size="icon" className="size-9 shrink-0" aria-label={`Remover o lead ${valor.nome}`} onClick={() => aoEscolher(null)}>
            <X />
          </Button>
        </div>
      </div>
    );
  }

  const mostrarLista = termo.trim().length > 0 && (resultados.length > 0 || !buscando);
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium">
        {rotulo}
      </label>
      <div className="relative">
        {buscando ? <Loader2 className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden /> : <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />}
        <Input id={id} value={termo} onChange={(e) => aoDigitar(e.target.value)} placeholder="Nome ou telefone" className="h-11 pl-9 text-base md:text-sm" autoComplete="off" role="combobox" aria-expanded={mostrarLista} aria-controls={`${id}-lista`} aria-autocomplete="list" />
      </div>
      {mostrarLista && (
        <ul id={`${id}-lista`} role="listbox" aria-label="Leads encontrados" className="max-h-56 overflow-y-auto rounded-lg border bg-popover p-1 text-sm">
          {resultados.map((l) => (
            <li key={l.id} role="option" aria-selected={false}>
              <button
                type="button"
                onClick={() => {
                  aoEscolher(l);
                  setTermo("");
                  setResultados([]);
                }}
                className="flex h-11 w-full items-center justify-between gap-2 rounded-[max(2px,calc(var(--raio-lg)-5px))] px-2 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
              >
                <span className="truncate">{l.nome}</span>
                {l.telefone && <span className="shrink-0 text-xs text-muted-foreground">{l.telefone}</span>}
              </button>
            </li>
          ))}
          {resultados.length === 0 && <li className="px-2 py-2 text-muted-foreground">Nenhum lead ativo com esse nome.</li>}
        </ul>
      )}
    </div>
  );
}
