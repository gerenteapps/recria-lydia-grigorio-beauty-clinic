"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, CalendarClock, Check, Flag, MoreHorizontal, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { diaCivilNoFuso } from "@/lib/agenda/fuso";
import { grupoDe, PRIORIDADES, rotuloDoPrazo } from "@/lib/atividades/agrupar";
import type { Atividade, Pessoa } from "@/lib/atividades/tipos";
import { adiar, cancelar, concluir, mudarPrioridade, reabrir, trocarResponsavel } from "@/modulos/atividades/acoes";
import { PontosDePrioridade } from "./SeletorDePrioridade";

// Uma tarefa na lista: check de 44 px (1 toque conclui; de novo reabre), título, prazo,
// lead e dono, bandeira de prioridade e o menu (adiar, prioridade, dono, cancelar).
// Estado otimista no check; se o banco recusar, volta e avisa. `motion-safe` só na nova.

export function ItemDeAtividade({ atividade: a, pessoas, fuso, agora, usuarioId, nova = false }: { atividade: Atividade; pessoas: Pessoa[]; fuso: string; agora: Date; usuarioId: string; nova?: boolean }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [feita, setFeita] = useState(a.status === "feita");
  const [statusDaProp, setStatusDaProp] = useState(a.status);
  if (a.status !== statusDaProp) {
    setStatusDaProp(a.status);
    setFeita(a.status === "feita");
  }

  function alternar() {
    const alvo = !feita;
    setFeita(alvo);
    iniciar(async () => {
      const r = alvo ? await concluir(a.id) : await reabrir(a.id);
      if (!r.ok) {
        setFeita(!alvo);
        toast.error(r.erro);
        return;
      }
      toast.success(alvo ? "Tarefa concluída." : "Tarefa reaberta.");
      router.refresh();
    });
  }

  function rodar(acao: () => Promise<{ ok: boolean; erro?: string }>, mensagem: string) {
    iniciar(async () => {
      const r = await acao();
      if (!r.ok) {
        toast.error(r.erro ?? "Não deu para salvar agora.");
        return;
      }
      toast.success(mensagem);
      router.refresh();
    });
  }

  const atrasada = !feita && a.vence_em !== null && grupoDe({ ...a, status: "pendente" }, diaCivilNoFuso(agora, fuso), fuso) === "atrasadas";
  const detalhes = [a.lead?.nome, a.responsavel?.nome, a.origem === "automacao" ? "via automação" : null].filter(Boolean);

  return (
    <li
      className={cn("flex items-start gap-1 rounded-dentro border border-borda bg-superficie pr-1 text-texto shadow-no transition-colors duration-(--dur-cor) hover:border-borda-forte", nova && "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2 motion-safe:duration-300")}
      data-status={feita ? "feita" : a.status}
    >
      <button
        type="button"
        onClick={alternar}
        disabled={pendente}
        aria-pressed={feita}
        aria-label={feita ? `Reabrir: ${a.titulo}` : `Concluir: ${a.titulo}`}
        className="grid size-11 shrink-0 place-items-center self-center rounded-full outline-none focus-visible:[&>span]:ring-3 focus-visible:[&>span]:ring-ring/50 disabled:opacity-60"
      >
        <span className={cn("grid size-6 place-items-center rounded-full border-2 transition-colors", feita ? "border-sucesso bg-sucesso text-background" : "border-muted-foreground/50 hover:border-foreground")}>
          {feita && <Check className="size-4" strokeWidth={3} aria-hidden />}
        </span>
      </button>
      <div className="min-w-0 flex-1 py-2.5">
        <p className={cn("text-sm leading-5 font-medium", feita && "text-muted-foreground line-through")}>{a.titulo}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
          <span className={cn(atrasada && "font-medium text-destructive")}>{feita && a.concluida_em ? `Feita ${rotuloDoPrazo(a.concluida_em, agora, fuso).toLowerCase()}` : rotuloDoPrazo(a.vence_em, agora, fuso)}</span>
          {detalhes.map((d) => (
            <span key={d} className="truncate">
              · {d}
            </span>
          ))}
          <PontosDePrioridade valor={a.prioridade} className="ml-0.5" />
        </p>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 self-center" aria-label={`Mais ações: ${a.titulo}`} disabled={pendente} />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56">
          {/* O rótulo do Base UI (Menu.GroupLabel) só vive dentro de um grupo: solto, o menu quebra ao abrir */}
          <DropdownMenuGroup>
            <DropdownMenuLabel className="truncate">{a.titulo}</DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          {!feita && (
            <>
              <DropdownMenuGroup>
                <DropdownMenuLabel className="text-xs text-muted-foreground">Adiar</DropdownMenuLabel>
                <DropdownMenuItem className="h-11" onClick={() => rodar(() => adiar(a.id, "amanha"), "Adiada para amanhã.")}>
                  <CalendarClock /> Para amanhã
                </DropdownMenuItem>
                <DropdownMenuItem className="h-11" onClick={() => rodar(() => adiar(a.id, "proxima_semana"), "Adiada para a próxima semana.")}>
                  <CalendarClock /> Para a próxima semana
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel className="text-xs text-muted-foreground">Prioridade</DropdownMenuLabel>
                {([1, 2, 3, 4] as const).map((p) => (
                  <DropdownMenuItem key={p} className="h-11" onClick={() => rodar(() => mudarPrioridade(a.id, p), `Prioridade ${PRIORIDADES[p].rotulo.toLowerCase()}.`)} aria-current={a.prioridade === p ? "true" : undefined}>
                    <Flag className={cn(a.prioridade === p && "fill-current")} /> {PRIORIDADES[p].rotulo}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel className="text-xs text-muted-foreground">Dono</DropdownMenuLabel>
                {pessoas.slice(0, 8).map((p) => (
                  <DropdownMenuItem key={p.id} className="h-11" onClick={() => rodar(() => trocarResponsavel(a.id, p.id), `Agora é de ${p.nome}.`)} aria-current={a.responsavel_id === p.id ? "true" : undefined}>
                    <UserRound /> {p.id === usuarioId ? `${p.nome} (eu)` : p.nome}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuItem className="h-11" onClick={() => rodar(() => trocarResponsavel(a.id, null), "Tarefa sem dono.")}>
                  <UserRound className="opacity-50" /> Sem dono
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem className="h-11" variant="destructive" onClick={() => rodar(() => cancelar(a.id), "Tarefa cancelada.")}>
            <Ban /> Cancelar tarefa
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
