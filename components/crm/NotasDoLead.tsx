"use client";

import { useRef, useTransition } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { adicionarNota, apagarNota } from "@/modulos/crm/acoes";
import type { LeadNota } from "@/modulos/crm/dal";
import { dataHora, tempoRelativo } from "@/lib/utils/formatos";
import { CLASSE_AREA } from "./campos";

// Notas da ficha: escrever (Ctrl/Cmd+Enter envia) e apagar a própria (admin apaga qualquer uma;
// o banco decide pela RLS).
export function NotasDoLead({ leadId, notas, usuarioId, ehAdmin, podeEscrever, agora }: { leadId: string; notas: LeadNota[]; usuarioId: string; ehAdmin: boolean; podeEscrever: boolean; agora: Date }) {
  const formulario = useRef<HTMLFormElement>(null);
  const [salvando, iniciar] = useTransition();
  const [apagando, iniciarApagar] = useTransition();

  function enviar(dados: FormData) {
    iniciar(async () => {
      const r = await adicionarNota(leadId, dados);
      if (r.ok) {
        formulario.current?.reset();
        toast.success("Nota adicionada.");
      } else toast.error(r.erro);
    });
  }

  return (
    <div className="space-y-4">
      {podeEscrever && (
        <form ref={formulario} action={enviar} className="space-y-2">
          <label htmlFor={`nota-${leadId}`} className="sr-only">
            Nova nota
          </label>
          <textarea
            id={`nota-${leadId}`}
            name="texto"
            required
            maxLength={4000}
            placeholder="Escreva uma nota: o que combinaram, o próximo passo…"
            className={CLASSE_AREA}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                formulario.current?.requestSubmit();
              }
            }}
          />
          <div className="flex justify-end">
            <Button type="submit" disabled={salvando} className="h-11 px-4">
              {salvando && <Loader2 className="animate-spin" aria-hidden />}
              Salvar nota
            </Button>
          </div>
        </form>
      )}
      {notas.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma nota ainda.</p>
      ) : (
        <ul className="space-y-3">
          {notas.map((nota) => (
            <li key={nota.id} className="rounded-dentro border bg-card p-3">
              <p className="text-sm whitespace-pre-wrap break-words">{nota.texto}</p>
              <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  {nota.autor?.nome ?? "Alguém da equipe"} ·{" "}
                  <time dateTime={nota.criado_em} title={dataHora(nota.criado_em)}>
                    {tempoRelativo(nota.criado_em, agora)}
                  </time>
                </span>
                {(ehAdmin || nota.criado_por === usuarioId) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11"
                    disabled={apagando}
                    aria-label="Apagar nota"
                    onClick={() =>
                      iniciarApagar(async () => {
                        const r = await apagarNota(nota.id);
                        if (r.ok) toast.success("Nota apagada.");
                        else toast.error(r.erro);
                      })
                    }
                  >
                    <Trash2 aria-hidden />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
