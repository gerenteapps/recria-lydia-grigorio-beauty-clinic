"use client";

import { useId, useMemo, useState } from "react";
import { ChevronDown, Inbox } from "lucide-react";
import { Cabecalho } from "@/components/layout/Cabecalho";
import { cn } from "@/lib/utils";
import type { Grupos } from "@/lib/atividades/agrupar";
import type { Atividade, Pessoa } from "@/lib/atividades/tipos";
import { AdicaoRapida } from "./AdicaoRapida";
import { FiltroDeDono } from "./FiltroDeDono";
import { ItemDeAtividade } from "./ItemDeAtividade";

// A tela de Atividades: adição rápida no topo, filtro por dono e as seções
// Atrasadas · Hoje · Próximas · Feitas (recolhida). A ordem vem do servidor (agrupar).

export function ListaDeAtividades({ grupos, pessoas, fuso, usuarioId, filtroDono, agoraIso }: { grupos: Grupos<Atividade>; pessoas: Pessoa[]; fuso: string; usuarioId: string; filtroDono: string; agoraIso: string }) {
  const [novaId, setNovaId] = useState<string | null>(null);
  const agora = useMemo(() => new Date(agoraIso), [agoraIso]);
  const pendentes = grupos.hoje.length + grupos.atrasadas.length + grupos.proximas.length;
  const resumo =
    pendentes === 0
      ? "Nada pendente."
      : `${pendentes} pendente${pendentes === 1 ? "" : "s"}${grupos.atrasadas.length ? `, ${grupos.atrasadas.length} atrasada${grupos.atrasadas.length === 1 ? "" : "s"}` : ""}`;

  const item = (a: Atividade) => <ItemDeAtividade key={a.id} atividade={a} pessoas={pessoas} fuso={fuso} agora={agora} usuarioId={usuarioId} nova={a.id === novaId} />;

  return (
    <div className="flex flex-col gap-4">
      <Cabecalho
        className="mb-0"
        modulo="Atividades"
        titulo="O que fazer hoje"
        subtitulo={resumo}
        acoes={<FiltroDeDono valor={filtroDono} pessoas={pessoas} />}
        contadores={[
          { rotulo: "Atrasadas", valor: grupos.atrasadas.length, tom: grupos.atrasadas.length > 0 ? "erro" : undefined },
          { rotulo: "Hoje", valor: grupos.hoje.length },
          { rotulo: "Próximas", valor: grupos.proximas.length },
          { rotulo: "Concluídas em 30 dias", valor: grupos.feitas.length },
        ]}
      />

      <AdicaoRapida aoCriar={setNovaId} />

      {grupos.atrasadas.length > 0 && (
        <Secao id="atrasadas" titulo="Atrasadas" quantidade={grupos.atrasadas.length} tom="alerta">
          {grupos.atrasadas.map(item)}
        </Secao>
      )}
      <Secao titulo="Hoje" quantidade={grupos.hoje.length} vazio="Nada para hoje. Que tal adiantar uma das próximas?">
        {grupos.hoje.map(item)}
      </Secao>
      <Secao titulo="Próximas" quantidade={grupos.proximas.length} vazio="Nenhuma tarefa agendada para os próximos dias.">
        {grupos.proximas.map(item)}
      </Secao>

      <details className="group rounded-cartao border border-borda bg-superficie">
        <summary className="flex h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-medium select-none [&::-webkit-details-marker]:hidden">
          <span>
            Feitas <span className="ml-1 text-muted-foreground tabular-nums">{grupos.feitas.length}</span>
          </span>
          <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        {grupos.feitas.length === 0 ? (
          <p className="px-3 pb-3 text-sm text-muted-foreground">Nada concluído nos últimos 30 dias.</p>
        ) : (
          <ul className="flex flex-col gap-2 p-2 pt-0" aria-label="Tarefas feitas">
            {grupos.feitas.map(item)}
          </ul>
        )}
      </details>
    </div>
  );
}

function Secao({ id: ancora, titulo, quantidade, vazio, tom, children }: { id?: string; titulo: string; quantidade: number; vazio?: string; tom?: "alerta"; children: React.ReactNode }) {
  const id = useId();
  return (
    <section id={ancora} aria-labelledby={id} className="flex scroll-mt-20 flex-col gap-2">
      <h2 id={id} className={cn("flex items-center gap-2 text-sm font-medium text-texto", tom === "alerta" && "text-erro")}>
        {titulo}
        <span className={cn("inline-flex h-5 min-w-5 items-center justify-center rounded-selo border border-borda bg-superficie px-1.5 text-[11px] text-texto-secundario tabular-nums", tom === "alerta" && "border-erro/30 bg-erro/10 text-erro-texto")}>{quantidade}</span>
      </h2>
      {quantidade === 0 ? (
        <p className="flex items-center gap-2 rounded-dentro border border-borda bg-superficie-2/60 px-3 py-4 text-sm text-texto-secundario">
          <Inbox className="size-4 shrink-0" aria-hidden /> {vazio}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">{children}</ul>
      )}
    </section>
  );
}
