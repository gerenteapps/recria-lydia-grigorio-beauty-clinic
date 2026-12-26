"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// Botão que pede confirmação num diálogo antes de uma ação destrutiva (apagar lead, etapa, funil,
// cancelar convite…). A ação devolve { ok, erro? }; o erro aparece no próprio diálogo.
export function ConfirmarAcao({
  rotulo,
  titulo,
  texto,
  confirmar = "Apagar",
  acao,
  aoConcluir,
  variante = "destructive",
  className,
  children,
}: {
  rotulo?: string;
  titulo: string;
  texto: string;
  confirmar?: string;
  acao: () => Promise<{ ok: boolean; erro?: string }>;
  aoConcluir?: () => void;
  variante?: "destructive" | "outline" | "ghost";
  className?: string;
  children?: React.ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  return (
    <>
      <Button
        type="button"
        variant={variante}
        className={className ?? "h-11 px-4"}
        aria-label={children && rotulo ? rotulo : undefined}
        onClick={() => {
          setErro(null);
          setAberto(true);
        }}
      >
        {children ?? rotulo}
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{titulo}</DialogTitle>
            <DialogDescription>{texto}</DialogDescription>
          </DialogHeader>
          {erro && (
            <p role="alert" className="rounded-dentro border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-erro-texto">
              {erro}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" className="h-11 px-4" onClick={() => setAberto(false)}>
              Voltar
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="h-11 px-4"
              disabled={pendente}
              onClick={() =>
                iniciar(async () => {
                  const r = await acao();
                  if (r.ok) {
                    setAberto(false);
                    aoConcluir?.();
                  } else setErro(r.erro ?? "Não deu certo. Tente de novo.");
                })
              }
            >
              {pendente && <Loader2 className="animate-spin" aria-hidden />}
              {confirmar}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
