import { Webhook } from "lucide-react";
import { tempoRelativo } from "@/lib/utils";
import type { EventoRecebido } from "@/modulos/assinaturas/dal";
import { ROTULO_DO_EVENTO } from "@/modulos/assinaturas/status";
import { PilulaDeStatus } from "./PilulaDeStatus";

// Os últimos avisos da AbacatePay (webhook): o que chegou, quando, e o que o sistema fez.
// Serve para o dono confiar que o pagamento "caiu" e para achar um erro sem abrir log.
export function EventosRecebidos({ eventos, agora = new Date() }: { eventos: EventoRecebido[]; agora?: Date }) {
  return (
    <section aria-labelledby="eventos-titulo" className="flex flex-col gap-2">
      <h2 id="eventos-titulo" className="flex items-center gap-2 text-h3 font-titulos">
        <Webhook aria-hidden className="size-4 text-muted-foreground" /> Avisos da AbacatePay
      </h2>
      {eventos.length === 0 ? (
        <p className="rounded-cartao border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
          Nenhum aviso recebido ainda. Quando um cliente pagar, renovar ou cancelar, aparece aqui.
        </p>
      ) : (
        <ul className="flex flex-col divide-y rounded-cartao border">
          {eventos.map((e) => (
            <li key={e.id} className="flex flex-col gap-1 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {ROTULO_DO_EVENTO[e.tipo] ?? e.tipo}
                  {e.dev_mode && <span className="ml-2 rounded-selo bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">teste</span>}
                </p>
                {e.erro && e.status !== "processado" && <p className="truncate text-xs text-muted-foreground" title={e.erro}>{e.erro}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <time dateTime={e.recebido_em} className="text-xs text-muted-foreground">{tempoRelativo(e.recebido_em, agora)}</time>
                <PilulaDeStatus tipo="evento" status={e.status} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
