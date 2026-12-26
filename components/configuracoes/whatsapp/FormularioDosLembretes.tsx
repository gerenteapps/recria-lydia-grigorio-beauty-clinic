"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { salvarLembretesDoWhatsapp } from "@/modulos/crm/conversa";

// Os lembretes ao paciente: quais saem (confirmação na hora, 24 h e 2 h antes) e o texto de cada um,
// com as variáveis {{nome}}, {{data}}, {{hora}} e {{empresa}}. Campos controlados (o React 19
// reinicia os não controlados depois da ação).

type Valores = { confirmacao_ativa: boolean; lembrete_24h_ativo: boolean; lembrete_2h_ativo: boolean; texto_confirmacao: string; texto_24h: string; texto_2h: string };

const ITENS = [
  { ativo: "confirmacao_ativa", texto: "texto_confirmacao", titulo: "Confirmação", ajuda: "Sai assim que o horário é marcado." },
  { ativo: "lembrete_24h_ativo", texto: "texto_24h", titulo: "Lembrete de véspera", ajuda: "Sai 24 h antes do horário." },
  { ativo: "lembrete_2h_ativo", texto: "texto_2h", titulo: "Lembrete do dia", ajuda: "Sai 2 h antes do horário." },
] as const;

export function FormularioDosLembretes({ inicial, podeConfigurar }: { inicial: Valores; podeConfigurar: boolean }) {
  const [v, setV] = useState<Valores>(inicial);
  const [pendente, iniciar] = useTransition();
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        iniciar(async () => {
          const r = await salvarLembretesDoWhatsapp(v);
          if (r.ok) toast.success("Lembretes salvos.");
          else toast.error(r.erro);
        });
      }}
    >
      {ITENS.map((item) => (
        <div key={item.ativo} className="flex flex-col gap-2 rounded-dentro border border-borda p-3">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor={item.ativo} className="flex flex-col items-start gap-0.5">
              <span className="text-sm font-medium text-texto">{item.titulo}</span>
              <span className="text-xs font-normal text-texto-secundario">{item.ajuda}</span>
            </Label>
            <Switch id={item.ativo} checked={v[item.ativo]} onCheckedChange={(marcado: boolean) => setV((a) => ({ ...a, [item.ativo]: marcado }))} disabled={!podeConfigurar || pendente} />
          </div>
          <label htmlFor={item.texto} className="sr-only">
            Texto de {item.titulo}
          </label>
          <textarea
            id={item.texto}
            value={v[item.texto]}
            onChange={(e) => setV((a) => ({ ...a, [item.texto]: e.target.value }))}
            rows={2}
            maxLength={1000}
            disabled={!podeConfigurar || pendente || !v[item.ativo]}
            className="foco-campo min-h-12 w-full resize-y rounded-[var(--raio-controle)] border border-input bg-superficie px-4 py-2.5 text-base text-foreground hover:border-texto-secundario focus-visible:border-primario-texto disabled:opacity-60"
          />
        </div>
      ))}
      <p className="text-xs text-texto-secundario">
        Variáveis: <code>{"{{nome}}"}</code> (o primeiro nome), <code>{"{{data}}"}</code>, <code>{"{{hora}}"}</code> e <code>{"{{empresa}}"}</code>. Só sai para quem tem telefone e não pediu para parar.
      </p>
      {podeConfigurar ? (
        <div>
          <Button type="submit" className="h-11 px-4" disabled={pendente}>
            Salvar os lembretes
          </Button>
        </div>
      ) : null}
    </form>
  );
}
