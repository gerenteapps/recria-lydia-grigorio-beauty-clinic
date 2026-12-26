"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, CalendarCheck, ChevronDown, CircleCheck, RotateCcw, UserCheck, UserX } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { formatarHora } from "@/lib/agenda/fuso";
import { ROTULO_DO_STATUS, type Compromisso, type StatusCompromisso } from "@/lib/agenda/tipos";
import { cancelar, mudarStatus } from "@/modulos/agenda/acoes";

// Cartão de um compromisso: hora, título, lead e responsável; o status é um Badge que abre
// o menu de ação rápida (Confirmar, Realizado, Faltou, Cancelar, Reativar). Estado otimista;
// se o banco recusar (ex.: reativar em cima de outro → 23P01), volta e avisa.

const ESTILO_DO_STATUS: Record<StatusCompromisso, string> = {
  agendado: "bg-secondary text-secondary-foreground",
  confirmado: "bg-primary/15 text-primary-texto",
  realizado: "bg-sucesso/15 text-sucesso-texto",
  faltou: "bg-aviso/15 text-aviso-texto",
  cancelado: "bg-muted text-muted-foreground",
};

const PONTO_DO_STATUS: Record<StatusCompromisso, string> = {
  agendado: "bg-muted-foreground",
  confirmado: "bg-primary",
  realizado: "bg-sucesso",
  faltou: "bg-aviso",
  cancelado: "bg-border",
};

type Transicao = { para: StatusCompromisso; rotulo: string; Icone: typeof CircleCheck };

const TRANSICOES: Record<StatusCompromisso, Transicao[]> = {
  agendado: [
    { para: "confirmado", rotulo: "Confirmar", Icone: UserCheck },
    { para: "realizado", rotulo: "Marcar como realizado", Icone: CircleCheck },
    { para: "faltou", rotulo: "Marcar falta", Icone: UserX },
    { para: "cancelado", rotulo: "Cancelar", Icone: Ban },
  ],
  confirmado: [
    { para: "realizado", rotulo: "Marcar como realizado", Icone: CircleCheck },
    { para: "faltou", rotulo: "Marcar falta", Icone: UserX },
    { para: "agendado", rotulo: "Voltar para agendado", Icone: RotateCcw },
    { para: "cancelado", rotulo: "Cancelar", Icone: Ban },
  ],
  realizado: [
    { para: "agendado", rotulo: "Voltar para agendado", Icone: RotateCcw },
    { para: "faltou", rotulo: "Marcar falta", Icone: UserX },
    { para: "cancelado", rotulo: "Cancelar", Icone: Ban },
  ],
  faltou: [
    { para: "agendado", rotulo: "Voltar para agendado", Icone: RotateCcw },
    { para: "realizado", rotulo: "Marcar como realizado", Icone: CircleCheck },
    { para: "cancelado", rotulo: "Cancelar", Icone: Ban },
  ],
  cancelado: [{ para: "agendado", rotulo: "Reativar", Icone: CalendarCheck }],
};

export function CartaoDoCompromisso({ compromisso: c, fuso, compacto = false }: { compromisso: Compromisso; fuso: string; compacto?: boolean }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [status, setStatus] = useState<StatusCompromisso>(c.status);
  const [statusDaProp, setStatusDaProp] = useState(c.status);
  // O servidor revalidou: a prop manda.
  if (c.status !== statusDaProp) {
    setStatusDaProp(c.status);
    setStatus(c.status);
  }

  function mudar(para: StatusCompromisso) {
    const antes = status;
    setStatus(para);
    iniciar(async () => {
      const r = para === "cancelado" ? await cancelar(c.id) : await mudarStatus(c.id, para);
      if (!r.ok) {
        setStatus(antes);
        toast.error(r.erro);
        return;
      }
      toast.success(`${c.titulo}: ${ROTULO_DO_STATUS[para].toLowerCase()}.`);
      router.refresh();
    });
  }

  const inicio = new Date(c.inicio_em);
  const fim = new Date(c.fim_em);
  const cancelado = status === "cancelado";
  const detalhe = [c.lead?.nome, c.lead?.telefone, c.responsavel?.nome ?? "Toda a equipe"].filter(Boolean).join(" · ");

  return (
    <article
      className={cn("respiro-cartao-compacto flex items-start gap-3 rounded-cartao border bg-card text-sm text-card-foreground", compacto && "gap-2 rounded-dentro p-2", cancelado && "opacity-70")}
      aria-label={`${c.titulo}, ${formatarHora(inicio, fuso)} às ${formatarHora(fim, fuso)}, ${ROTULO_DO_STATUS[status]}`}
      data-status={status}
    >
      <div className={cn("flex shrink-0 flex-col items-start tabular-nums", compacto ? "w-11 text-xs" : "w-14")}>
        <span className="font-medium">{formatarHora(inicio, fuso)}</span>
        {!compacto && <span className="text-xs text-muted-foreground">{formatarHora(fim, fuso)}</span>}
      </div>
      <div className="min-w-0 flex-1 self-center">
        <p className={cn("truncate font-medium", cancelado && "line-through")}>{c.titulo}</p>
        {!compacto && <p className="truncate text-xs text-muted-foreground">{detalhe}</p>}
        {!compacto && c.forcado && <p className="text-xs text-aviso">Marcado por cima de um conflito</p>}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button type="button" variant="ghost" className={cn("shrink-0 gap-1 px-2", compacto ? "size-9 px-0" : "h-11")} aria-label={`Status: ${ROTULO_DO_STATUS[status]}. Mudar`} disabled={pendente} />}
        >
          {compacto ? (
            <span className={cn("size-2.5 rounded-full", PONTO_DO_STATUS[status])} aria-hidden />
          ) : (
            <>
              <Badge className={cn("h-6 px-2.5", ESTILO_DO_STATUS[status], cancelado && "line-through")}>{ROTULO_DO_STATUS[status]}</Badge>
              <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
            </>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56">
          {/* O rótulo do Base UI (Menu.GroupLabel) só vive dentro de um grupo: solto, o menu quebra ao abrir */}
          <DropdownMenuGroup>
            <DropdownMenuLabel className="truncate">{c.titulo}</DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          {TRANSICOES[status].map(({ para, rotulo, Icone }) => (
            <DropdownMenuItem key={para} className="h-11" variant={para === "cancelado" ? "destructive" : "default"} onClick={() => mudar(para)}>
              <Icone /> {rotulo}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </article>
  );
}
