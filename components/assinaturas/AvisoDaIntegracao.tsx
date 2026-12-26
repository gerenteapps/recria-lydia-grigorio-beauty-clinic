import { FlaskConical, Info, TriangleAlert } from "lucide-react";
import { descreverEstado, type EstadoDaIntegracao } from "@/lib/abacatepay/estado";
import { cn } from "@/lib/utils";

// Faixa no topo do módulo dizendo com que AbacatePay o sistema está falando: ensaio (sem
// cobrança real), sem chave, chave de teste ou produção sem o segredo do webhook. Só o
// prefixo da chave aparece, nunca o valor. Em produção configurada, não mostra nada.
export function AvisoDaIntegracao({ estado, className }: { estado: EstadoDaIntegracao; className?: string }) {
  const tudoCerto = estado.modo === "real" && estado.chave === "producao" && estado.webhook;
  if (tudoCerto) return null;
  const alerta = estado.modo === "real" && (estado.chave === "ausente" || !estado.webhook);
  const Icone = estado.modo === "ensaio" ? FlaskConical : alerta ? TriangleAlert : Info;
  return (
    <div
      role="status"
      className={cn(
        "respiro-cartao-compacto flex items-start gap-3 rounded-cartao border text-sm",
        alerta ? "border-aviso/40 bg-aviso/10" : "border-info/30 bg-info/10",
        className,
      )}
    >
      <Icone aria-hidden className={cn("mt-0.5 size-4 shrink-0", alerta ? "text-aviso" : "text-info")} />
      <div className="min-w-0">
        <p>{descreverEstado(estado)}</p>
        {estado.modo === "real" && estado.chave !== "ausente" && !estado.webhook && (
          <p className="mt-1 text-muted-foreground">Sem o segredo do webhook, os pagamentos só aparecem aqui pela conferência de hora em hora.</p>
        )}
        {estado.modo === "real" && estado.chave === "ausente" && (
          <p className="mt-1 text-muted-foreground">Na AbacatePay: Integração › API › Nova chave (versão v2, com Produto, Cliente e Assinatura em criar e ler).</p>
        )}
      </div>
    </div>
  );
}
