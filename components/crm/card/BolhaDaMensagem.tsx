"use client";

import { AlertCircle, Bot, Check, CheckCheck, Clock, Smartphone, UserRound, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { quemMandou } from "@/lib/crm/card";
import { Midia } from "./Midia";
import type { MensagemDoCard } from "./tipos";

// Um balão da conversa no padrão do Venttur: a entrada à esquerda, a saída à direita com quem mandou
// por cima ("pelo WhatsApp" quando saiu do celular, o nome de quem respondeu pelo CRM, IA, Automação),
// a hora e os tiques (✓ enviada, ✓✓ entregue, ✓✓ azul lida). O evento do card é uma pílula no meio.

const hora = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

const ICONES = {
  celular: <Smartphone className="size-3" aria-hidden />,
  ia: <Bot className="size-3" aria-hidden />,
  automacao: <Zap className="size-3" aria-hidden />,
  pessoa: <UserRound className="size-3" aria-hidden />,
} as const;

function Tique({ m }: { m: MensagemDoCard }) {
  if (m.direcao !== "saida") return null;
  if (m.status === "erro") return <AlertCircle className="size-3.5 text-erro-texto" aria-label={`Não saiu${m.erro ? `: ${m.erro}` : ""}`} />;
  if (m.status === "enviando") return <Clock className="size-3.5" aria-label="Enviando" />;
  if (m.status === "lida") return <CheckCheck className="size-3.5 text-[var(--tique-lido)]" aria-label="Lida" />;
  if (m.status === "entregue") return <CheckCheck className="size-3.5" aria-label="Entregue" />;
  return <Check className="size-3.5" aria-label="Enviada" />;
}

export function PilulaDaConversa({ texto, testId }: { texto: string; testId?: string }) {
  return (
    <div className="flex justify-center py-1" data-testid={testId}>
      <span className="rounded-selo bg-superficie/90 px-3 py-1 text-xs text-texto-secundario shadow-cartao">{texto}</span>
    </div>
  );
}

export function BolhaDaMensagem({ m, nomes }: { m: MensagemDoCard; nomes: Readonly<Record<string, string>> }) {
  const quem = quemMandou(m, nomes);
  if (quem.tipo === "sistema") return <PilulaDaConversa texto={m.texto ?? ""} testId="evento-do-card" />;
  const minha = m.direcao === "saida";
  return (
    <div className={cn("flex flex-col gap-0.5", minha ? "items-end" : "items-start")} data-testid="mensagem" data-direcao={m.direcao} data-autor={m.autor}>
      {quem.rotulo ? (
        <span className="inline-flex items-center gap-1 px-1 text-[11px] text-texto-secundario italic">
          {quem.tipo !== "lead" ? ICONES[quem.tipo as keyof typeof ICONES] : null}
          {quem.rotulo}
        </span>
      ) : null}
      <div
        className={cn(
          "max-w-[82%] rounded-dentro px-3 py-2 text-sm text-texto shadow-cartao md:max-w-[70%]",
          minha ? "bg-[var(--bolha-saida)]" : "bg-[var(--bolha-entrada)]",
          m.status === "erro" && "ring-1 ring-erro",
        )}
      >
        {m.tipo !== "texto" ? <Midia m={m} /> : null}
        {m.texto ? <p className="break-words whitespace-pre-wrap">{m.texto}</p> : null}
        <span className="mt-1 flex items-center justify-end gap-1 text-[11px] text-texto-secundario">
          {hora.format(new Date(m.enviada_em ?? m.criado_em))} <Tique m={m} />
        </span>
        {m.status === "erro" && m.erro ? <span className="mt-1 block text-[11px] text-erro-texto">Não saiu: {m.erro}</span> : null}
      </div>
    </div>
  );
}
