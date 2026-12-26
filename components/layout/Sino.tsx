"use client";

import Link from "@/components/ui/link";
import { useTransition } from "react";
import { Bell, CheckCheck } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Notificacao } from "@/lib/notificacoes";
import { marcarAvisosComoLidos } from "@/lib/notificacoes/acoes";
import { cn, tempoRelativo } from "@/lib/utils";

// Sino do topo (o do workspace do ecomflow): ponto vermelho quando há aviso não lido; a lista abre
// num menu com os últimos avisos (automações, lembretes da agenda, pagamentos) e "Marcar como lidos".
export function Sino({ itens, naoLidas, className }: { itens: Notificacao[]; naoLidas: number; className?: string }) {
  const [pendente, iniciar] = useTransition();
  const rotulo = naoLidas > 0 ? `Avisos: ${naoLidas} ${naoLidas === 1 ? "não lido" : "não lidos"}` : "Avisos";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={rotulo}
            title="Avisos"
            className={cn(
              "relative grid size-11 shrink-0 place-items-center rounded-controle text-texto-secundario transition-colors duration-(--dur-cor) hover:bg-superficie-2 hover:text-texto focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-anel-foco data-popup-open:bg-superficie-2 data-popup-open:text-texto",
              className,
            )}
          />
        }
      >
        <Bell className="size-[18px]" aria-hidden />
        {naoLidas > 0 && <span aria-hidden className="absolute top-2 right-2.5 size-2 rounded-full bg-erro-cheio ring-2 ring-superficie" />}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[min(22rem,calc(100vw-2rem))] p-1.5">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center justify-between gap-2 px-2 py-1.5">
            <span className="text-sm font-medium text-texto">Avisos</span>
            {naoLidas > 0 && <span className="text-xs font-normal text-erro">{naoLidas === 1 ? "1 novo" : `${naoLidas} novos`}</span>}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {itens.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-texto-secundario">Nenhum aviso por enquanto. Lembretes da agenda e avisos das automações aparecem aqui.</p>
        ) : (
          itens.map((n) => (
            <DropdownMenuItem key={n.id} render={n.link ? <Link href={n.link} /> : undefined} className="items-start gap-2.5 px-2 py-2">
              <span aria-hidden className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", n.lida ? "bg-transparent" : "bg-primario")} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className={cn("truncate text-sm", n.lida ? "text-texto-secundario" : "font-medium text-texto")}>{n.titulo}</span>
                {n.corpo && <span className="line-clamp-2 text-xs text-texto-secundario">{n.corpo}</span>}
                <span className="text-[11px] text-texto-secundario">{tempoRelativo(n.criado_em)}</span>
              </span>
            </DropdownMenuItem>
          ))
        )}
        {naoLidas > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={pendente} onClick={() => iniciar(async () => void (await marcarAvisosComoLidos()))} className="gap-2 px-2 text-sm">
              <CheckCheck className="size-4" aria-hidden /> Marcar todos como lidos
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
