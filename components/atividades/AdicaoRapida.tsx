"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BuscaDeLead } from "@/components/agenda/BuscaDeLead";
import { PRAZOS_RAPIDOS, ROTULO_DO_PRAZO, type LeadResumo, type PrazoRapido } from "@/lib/atividades/tipos";
import { buscarLeadsAcao, criarAtividade } from "@/modulos/atividades/acoes";
import { SeletorDePrioridade, type Prioridade } from "./SeletorDePrioridade";

// Adição rápida: digitar e dar Enter cria a tarefa para hoje (18:00 no fuso da empresa),
// prioridade normal, para quem está logado. Prazo, prioridade e lead são opcionais e ficam
// à mão na mesma linha. O foco volta ao campo para encadear várias.

export function AdicaoRapida({ aoCriar }: { aoCriar: (id: string) => void }) {
  const router = useRouter();
  const campo = useRef<HTMLInputElement>(null);
  const [titulo, setTitulo] = useState("");
  const [prazo, setPrazo] = useState<PrazoRapido>("hoje");
  const [prioridade, setPrioridade] = useState<Prioridade>(3);
  const [comLead, setComLead] = useState(false);
  const [lead, setLead] = useState<LeadResumo | null>(null);
  const [pendente, iniciar] = useTransition();

  function enviar(e: FormEvent) {
    e.preventDefault();
    const t = titulo.trim();
    if (!t) return;
    iniciar(async () => {
      const r = await criarAtividade({ titulo: t, prazo, prioridade, lead_id: lead?.id ?? null });
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      setTitulo("");
      setLead(null);
      aoCriar(r.dados.id);
      toast.success("Tarefa criada.");
      router.refresh();
      campo.current?.focus();
    });
  }

  return (
    <form onSubmit={enviar} className="respiro-cartao-compacto flex flex-col gap-2 rounded-cartao border bg-card text-card-foreground" aria-label="Adicionar tarefa">
      <Input
        ref={campo}
        value={titulo}
        onChange={(e) => setTitulo(e.target.value)}
        placeholder="Nova tarefa. Enter cria para hoje."
        aria-label="Título da nova tarefa"
        className="h-11 text-base md:text-sm"
        autoComplete="off"
        maxLength={200}
        enterKeyHint="done"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor="prazo-rapido" className="sr-only">
          Prazo
        </Label>
        <select id="prazo-rapido" value={prazo} onChange={(e) => setPrazo(e.target.value as PrazoRapido)} className="h-11 rounded-controle border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30">
          {PRAZOS_RAPIDOS.map((p) => (
            <option key={p} value={p}>
              {ROTULO_DO_PRAZO[p]}
            </option>
          ))}
        </select>
        <SeletorDePrioridade valor={prioridade} aoMudar={setPrioridade} />
        <Button type="button" variant={comLead || lead ? "secondary" : "ghost"} className="h-11" aria-pressed={comLead} onClick={() => setComLead((v) => !v)}>
          <UserRound /> Lead
        </Button>
        <Button type="submit" className="ml-auto h-11" disabled={pendente || !titulo.trim()}>
          {pendente ? <Loader2 className="animate-spin" /> : <Plus />} Adicionar
        </Button>
      </div>
      {(comLead || lead) && <BuscaDeLead valor={lead} aoEscolher={setLead} buscar={buscarLeadsAcao} rotulo="Ligar a um lead (opcional)" />}
    </form>
  );
}
