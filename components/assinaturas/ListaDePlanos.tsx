"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { EstadoVazio } from "@/components/layout/EstadoVazio";
import { alternarPlano } from "@/modulos/assinaturas/acoes";
import { precoDoPlano, type Periodicidade } from "@/modulos/assinaturas/status";
import { cn } from "@/lib/utils";

// Planos da empresa. Desativar esconde o plano da "Nova assinatura" sem mexer em quem já
// assina. "Na AbacatePay" mostra se o produto com ciclo já foi criado lá.

export interface PlanoDaLista {
  id: string;
  nome: string;
  descricao: string | null;
  preco_centavos: number;
  periodicidade: Periodicidade;
  ativo: boolean;
  abacatepay_produto_id: string | null;
  assinantes: number;
}

function Alternar({ plano }: { plano: PlanoDaLista }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  return (
    <Switch
      checked={plano.ativo}
      disabled={pendente}
      aria-label={plano.ativo ? `Desativar ${plano.nome}` : `Ativar ${plano.nome}`}
      onCheckedChange={(ativo: boolean) =>
        iniciar(async () => {
          const r = await alternarPlano(plano.id, ativo);
          if (!r.ok) toast.error(r.erro);
          else router.refresh();
        })
      }
    />
  );
}

export function ListaDePlanos({ planos, podeEditar }: { planos: PlanoDaLista[]; podeEditar: boolean }) {
  if (planos.length === 0) {
    return <EstadoVazio icone="package" titulo="Nenhum plano ainda" texto="Crie o plano que você vende: nome, preço e se a cobrança é mensal ou anual." />;
  }
  return (
    <ul className="flex flex-col gap-2" aria-label="Planos">
      {planos.map((p) => (
        <li key={p.id} className={cn("flex items-center justify-between gap-3 rounded-dentro border bg-card p-3", !p.ativo && "opacity-70")} data-testid="plano">
          <div className="min-w-0">
            <p className="truncate font-medium">{p.nome}</p>
            <p className="text-sm text-muted-foreground tabular-nums">{precoDoPlano(p)}</p>
            <p className="text-xs text-muted-foreground">
              {p.assinantes === 1 ? "1 assinatura" : `${p.assinantes} assinaturas`} · {p.abacatepay_produto_id ? "na AbacatePay" : "vai para a AbacatePay na 1ª cobrança"}
              {!p.ativo && " · desativado"}
            </p>
          </div>
          {podeEditar && <Alternar plano={p} />}
        </li>
      ))}
    </ul>
  );
}
