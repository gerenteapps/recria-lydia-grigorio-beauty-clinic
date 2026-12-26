"use client";

import { useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { ArrowRight, History, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { apagarAutomacao, mudarStatus } from "@/modulos/automacoes/acoes";
import type { StatusDaAutomacao } from "@/lib/automacoes/tipos";

export interface DadosDoCartao {
  id: string;
  nome: string;
  status: StatusDaAutomacao;
  status_motivo: string | null;
  quando: string;
  faca: string;
  execucoes: number;
  simuladas: number;
  falhas: number;
}

const ROTULO_DO_STATUS: Record<StatusDaAutomacao, { texto: string; variante: "sucesso" | "secondary" | "aviso" | "erro" }> = {
  ativa: { texto: "Ligada", variante: "sucesso" },
  pausada: { texto: "Pausada", variante: "secondary" },
  rascunho: { texto: "Rascunho", variante: "secondary" },
  pausada_pelo_sistema: { texto: "Pausada pelo sistema", variante: "erro" },
};

// Um cartão "Quando X → Faça Y" com o switch de ligar/pausar (admin), os números dos
// últimos 7 dias e os atalhos para editar, ver o histórico e apagar.
export function CartaoDaAutomacao({ automacao, podeEditar }: { automacao: DadosDoCartao; podeEditar: boolean }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [status, setStatus] = useState(automacao.status);
  const rotulo = ROTULO_DO_STATUS[status];

  function ligar(ligado: boolean) {
    iniciar(async () => {
      const r = await mudarStatus(automacao.id, ligado ? "ativa" : "pausada");
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      setStatus(ligado ? "ativa" : "pausada");
      toast.success(ligado ? "Automação ligada." : "Automação pausada.");
      router.refresh();
    });
  }

  function apagar() {
    if (!window.confirm(`Apagar "${automacao.nome}"? O que estiver no meio é cancelado.`)) return;
    iniciar(async () => {
      const r = await apagarAutomacao(automacao.id);
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      toast.success("Automação apagada.");
      router.refresh();
    });
  }

  return (
    <article aria-label={automacao.nome} className="respiro-cartao flex min-w-0 flex-col gap-3 rounded-cartao border bg-card">
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="truncate font-titulos text-h3">{automacao.nome}</h2>
          <Badge variant={rotulo.variante}>{rotulo.texto}</Badge>
        </div>
        {podeEditar && (
          <label className="flex min-h-11 shrink-0 items-center gap-2 text-sm">
            <span className="sr-only">Ligar {automacao.nome}</span>
            <Switch checked={status === "ativa"} disabled={pendente} onCheckedChange={ligar} aria-label={`Ligar ${automacao.nome}`} />
          </label>
        )}
      </header>

      <p className="flex flex-col gap-1 text-sm sm:flex-row sm:flex-wrap sm:items-center sm:gap-2">
        <span>
          <span className="rotulo text-muted-foreground">Quando </span>
          {automacao.quando}
        </span>
        <ArrowRight className="hidden size-4 text-muted-foreground sm:block" aria-hidden />
        <span>
          <span className="rotulo text-muted-foreground">Faça </span>
          {automacao.faca}
        </span>
      </p>

      {status === "pausada_pelo_sistema" && automacao.status_motivo && <p className="rounded-dentro bg-erro/10 p-2 text-sm text-erro-texto">{automacao.status_motivo}</p>}

      <p className="text-pequeno text-muted-foreground">
        {automacao.execucoes === 0 ? "Nenhuma execução nos últimos 7 dias." : `${automacao.execucoes} ${automacao.execucoes === 1 ? "execução" : "execuções"} em 7 dias`}
        {automacao.simuladas > 0 && ` · ${automacao.simuladas} simuladas`}
        {automacao.falhas > 0 && ` · ${automacao.falhas} com falha`}
      </p>

      <footer className="flex flex-wrap gap-2">
        {podeEditar && (
          <Link href={`/automacoes/${automacao.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Pencil aria-hidden /> Editar
          </Link>
        )}
        <Link href={`/automacoes/${automacao.id}/historico`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
          <History aria-hidden /> Histórico
        </Link>
        {podeEditar && (
          <Button variant="ghost" size="sm" onClick={apagar} disabled={pendente} className="ml-auto text-erro" aria-label={`Apagar ${automacao.nome}`}>
            <Trash2 aria-hidden /> Apagar
          </Button>
        )}
      </footer>
    </article>
  );
}
