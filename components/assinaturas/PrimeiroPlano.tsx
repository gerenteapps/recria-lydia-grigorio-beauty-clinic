"use client";

import { useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { criarPlanoDaOferta } from "@/modulos/assinaturas/acoes";
import { moeda } from "@/lib/utils";
import { precoDoPlano, type Periodicidade } from "@/modulos/assinaturas/status";

// 1º acesso: sem nenhum plano, oferece criar o da oferta que o usuário contou à Recr.ia
// (recria.config.json › oferta). Membro só vê o convite para pedir a um admin.
export function PrimeiroPlano({
  oferta,
  podeCriar,
}: {
  oferta: { nome_do_plano: string; preco_centavos: number; periodicidade: Periodicidade; descricao_curta?: string } | null;
  podeCriar: boolean;
}) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();

  function criar() {
    iniciar(async () => {
      const r = await criarPlanoDaOferta();
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      if (r.aviso) toast.message(r.aviso);
      else toast.success("Plano criado. Agora é só cobrar.");
      router.refresh();
    });
  }

  const preco = oferta ? precoDoPlano(oferta) : null;
  return (
    <Card className="border-primary/30" data-testid="primeiro-plano">
      <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-tile bg-primary/15 text-primario-texto">
            <Sparkles aria-hidden className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="font-medium">Comece pelo seu primeiro plano</p>
            <p className="text-sm text-muted-foreground">
              {oferta
                ? `Você contou à Recr.ia que vende o ${oferta.nome_do_plano} por ${preco}.${oferta.descricao_curta ? ` ${oferta.descricao_curta}.` : ""}`
                : "Crie o plano que você vende: nome, preço e se a cobrança é mensal ou anual."}
            </p>
            {!podeCriar && <p className="mt-1 text-sm text-muted-foreground">Peça a um admin para criar o primeiro plano.</p>}
          </div>
        </div>
        {podeCriar && (
          <div className="flex flex-col gap-2 sm:items-end">
            {oferta ? (
              <Button type="button" className="h-11" onClick={criar} disabled={pendente}>
                {pendente && <Loader2 aria-hidden className="animate-spin" />} Criar “{oferta.nome_do_plano}” por {moeda(oferta.preco_centavos)}
              </Button>
            ) : null}
            <Button variant={oferta ? "link" : "default"} className="h-11 min-h-11" render={<Link href="/assinaturas/planos" />}>
              {oferta ? "Criar outro plano" : "Criar plano"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
