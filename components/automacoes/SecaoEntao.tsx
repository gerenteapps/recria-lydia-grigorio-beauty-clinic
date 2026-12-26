"use client";

import { ArrowDown, ArrowUp, Bell, Clock, Kanban, ListChecks, MessageCircle, Send, Trash2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LIMITES, ROTULO_DO_PASSO, TIPOS_DE_PASSO } from "@/lib/automacoes/definicao";
import type { Passo, Problema, TipoDeGatilho, TipoDePasso } from "@/lib/automacoes/tipos";
import type { OpcoesDoEditor } from "@/modulos/automacoes/tipos";
import { EditorDoPasso, novoPasso } from "./PassosDoEditor";

// Etapa 3: os passos, em ordem. Adicionar, subir, descer e tirar; cada passo abre o seu editor.

const ICONE: Record<TipoDePasso, React.ComponentType<{ className?: string }>> = {
  esperar: Clock,
  criar_tarefa: ListChecks,
  avisar_no_sino: Bell,
  enviar_whatsapp: MessageCircle,
  mover_lead: Kanban,
  trocar_responsavel: UserRound,
  webhook: Send,
};

export function SecaoEntao({ passos, aoMudar, opcoes, tipoDoGatilho, problemas }: { passos: Passo[]; aoMudar: (p: Passo[]) => void; opcoes: OpcoesDoEditor; tipoDoGatilho: TipoDeGatilho | null; problemas: Problema[] }) {
  const mudar = (i: number, p: Passo) => aoMudar(passos.map((x, j) => (j === i ? p : x)));
  const tirar = (i: number) => aoMudar(passos.filter((_, j) => j !== i));
  const trocar = (i: number, j: number) => {
    if (j < 0 || j >= passos.length) return;
    const novos = [...passos];
    [novos[i], novos[j]] = [novos[j]!, novos[i]!];
    aoMudar(novos);
  };
  const erroGeral = problemas.find((p) => p.nivel === "erro" && p.caminho === "passos")?.mensagem;

  return (
    <div className="flex flex-col gap-4">
      {passos.length === 0 && <p className="respiro-cartao rounded-cartao border border-dashed text-sm text-muted-foreground">Nenhum passo ainda. Escolha abaixo o que a automação faz.</p>}

      <ol className="flex flex-col gap-3">
        {passos.map((p, i) => {
          const Icone = ICONE[p.tipo];
          return (
            <li key={p.id} aria-label={`Passo ${i + 1}: ${ROTULO_DO_PASSO[p.tipo]}`} className="respiro-cartao-compacto flex flex-col gap-3 rounded-cartao border bg-card">
              <div className="flex items-center gap-2">
                <span className="grid size-8 shrink-0 place-items-center rounded-tile bg-primario/15 text-primario-texto">
                  <Icone className="size-4" />
                </span>
                <p className="min-w-0 flex-1 truncate text-sm font-medium">
                  {i + 1}. {ROTULO_DO_PASSO[p.tipo]}
                </p>
                <Button type="button" variant="ghost" size="icon-sm" onClick={() => trocar(i, i - 1)} disabled={i === 0} aria-label={`Subir o passo ${i + 1}`}>
                  <ArrowUp aria-hidden />
                </Button>
                <Button type="button" variant="ghost" size="icon-sm" onClick={() => trocar(i, i + 1)} disabled={i === passos.length - 1} aria-label={`Descer o passo ${i + 1}`}>
                  <ArrowDown aria-hidden />
                </Button>
                <Button type="button" variant="ghost" size="icon-sm" onClick={() => tirar(i)} aria-label={`Tirar o passo ${i + 1}`}>
                  <Trash2 aria-hidden />
                </Button>
              </div>
              <EditorDoPasso passo={p} indice={i} aoMudar={(novo) => mudar(i, novo)} opcoes={opcoes} tipoDoGatilho={tipoDoGatilho} problemas={problemas} />
            </li>
          );
        })}
      </ol>

      {erroGeral && (
        <p role="alert" className="text-pequeno text-erro">
          {erroGeral}
        </p>
      )}

      {passos.length < LIMITES.passos && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Adicionar passo</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {TIPOS_DE_PASSO.map((tipo) => {
              const Icone = ICONE[tipo];
              return (
                <Button key={tipo} type="button" variant="outline" onClick={() => aoMudar([...passos, novoPasso(tipo)])} className="h-auto min-h-11 justify-start whitespace-normal py-2 text-left">
                  <Icone className="size-4" />
                  {ROTULO_DO_PASSO[tipo]}
                </Button>
              );
            })}
          </div>
        </fieldset>
      )}
    </div>
  );
}
