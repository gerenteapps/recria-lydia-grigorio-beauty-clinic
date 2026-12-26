"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, Loader2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { abrirPortal, cancelarAssinatura } from "@/modulos/assinaturas/acoes";
import type { StatusAssinatura } from "@/modulos/assinaturas/status";
import { LinkDeCobranca } from "./LinkDeCobranca";

// Ações de uma linha da tabela: copiar/abrir o link (pendente), portal do assinante (depois do
// 1º pagamento) e cancelar (admin, com confirmação: na AbacatePay o cancelamento é imediato).
export function AcoesDaAssinatura({
  id,
  status,
  urlPagamento,
  cliente,
  cancelaNoFimDoCiclo,
  podeCancelar,
}: {
  id: string;
  status: StatusAssinatura;
  urlPagamento: string | null;
  cliente: string;
  cancelaNoFimDoCiclo: boolean;
  podeCancelar: boolean;
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [cancelando, iniciarCancelar] = useTransition();
  const [abrindo, iniciarPortal] = useTransition();

  function cancelar() {
    iniciarCancelar(async () => {
      const r = await cancelarAssinatura(id);
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      toast.success(`Assinatura de ${cliente} cancelada.`);
      setAberto(false);
      router.refresh();
    });
  }

  function portal() {
    iniciarPortal(async () => {
      const r = await abrirPortal(id);
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      window.open(r.dados.url, "_blank", "noopener,noreferrer");
    });
  }

  const ativa = status === "ativa" || status === "atrasada";
  const cancelavel = podeCancelar && (status === "pendente" || ativa) && !cancelaNoFimDoCiclo;

  return (
    <div className="flex flex-wrap items-center gap-1">
      {status === "pendente" && urlPagamento && <LinkDeCobranca url={urlPagamento} compacto />}
      {ativa && (
        <Button type="button" variant="ghost" size="lg" className="h-10" onClick={portal} disabled={abrindo}>
          {abrindo ? <Loader2 aria-hidden className="animate-spin" /> : <UserRound aria-hidden />} Portal
        </Button>
      )}
      {cancelavel && (
        <Dialog open={aberto} onOpenChange={setAberto}>
          <DialogTrigger render={<Button type="button" variant="ghost" size="lg" className="h-10 text-erro hover:text-erro" />}>
            <Ban aria-hidden /> Cancelar
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Cancelar a assinatura de {cliente}?</DialogTitle>
              <DialogDescription>
                {status === "pendente"
                  ? "O link deixa de valer aqui. Se o cliente já tiver pago, a AbacatePay avisa e a assinatura volta."
                  : "A AbacatePay para de cobrar agora e o acesso acaba já. Não dá para desfazer: para voltar, crie uma assinatura nova."}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" className="h-11" />}>Voltar</DialogClose>
              <Button type="button" variant="destructive" className="h-11" onClick={cancelar} disabled={cancelando}>
                {cancelando && <Loader2 aria-hidden className="animate-spin" />} Cancelar assinatura
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
