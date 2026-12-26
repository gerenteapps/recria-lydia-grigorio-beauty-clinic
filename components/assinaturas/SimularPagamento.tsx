"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { simularPagamentoDeEnsaio } from "@/modulos/assinaturas/acoes";

// Só no ensaio: manda um subscription.completed assinado para o próprio webhook e volta para
// a lista, onde a pílula vira Ativa e o MRR sobe.
export function SimularPagamento({ checkoutId }: { checkoutId: string }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  function simular() {
    iniciar(async () => {
      const r = await simularPagamentoDeEnsaio(checkoutId);
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      toast.success(r.dados.duplicado ? "Esse pagamento já tinha sido registrado." : "Pagamento confirmado. Assinatura ativa.");
      router.push("/assinaturas");
      router.refresh();
    });
  }
  return (
    <Button type="button" className="h-12 w-full" onClick={simular} disabled={pendente}>
      {pendente ? <Loader2 aria-hidden className="animate-spin" /> : <Zap aria-hidden />} Simular pagamento
    </Button>
  );
}
