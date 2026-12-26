import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EstadoVazio } from "@/components/layout/EstadoVazio";
import { dataHora, moeda } from "@/lib/utils";
import type { Cobranca } from "@/modulos/assinaturas/dal";
import { ROTULO_DO_METODO } from "@/modulos/assinaturas/status";
import { PilulaDeStatus } from "./PilulaDeStatus";

// Cada pagamento (ou tentativa) que a AbacatePay avisou: valor, método, situação e quando.
export function ListaDeCobrancas({ cobrancas }: { cobrancas: Cobranca[] }) {
  if (cobrancas.length === 0) {
    return <EstadoVazio icone="receipt" titulo="Nenhuma cobrança ainda" texto="Os pagamentos aparecem aqui assim que a AbacatePay avisa: na hora, pelo webhook." />;
  }
  return (
    <>
      <ul className="flex flex-col gap-2 md:hidden" aria-label="Cobranças">
        {cobrancas.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-3 rounded-dentro border bg-card p-3" data-testid="cobranca">
            <div className="min-w-0">
              <p className="truncate font-medium">{c.cliente?.nome ?? "Cliente"}</p>
              <p className="text-xs text-muted-foreground">
                {dataHora(c.paga_em ?? c.criado_em)}
                {c.metodo ? ` · ${ROTULO_DO_METODO[c.metodo] ?? c.metodo}` : ""}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className="font-medium tabular-nums">{moeda(c.valor_centavos)}</span>
              <PilulaDeStatus tipo="cobranca" status={c.status} />
            </div>
          </li>
        ))}
      </ul>
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Cliente</TableHead>
              <TableHead>Quando</TableHead>
              <TableHead>Método</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead className="text-right">Valor</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {cobrancas.map((c) => (
              <TableRow key={c.id} data-testid="cobranca">
                <TableCell className="font-medium">{c.cliente?.nome ?? "Cliente"}</TableCell>
                <TableCell className="text-muted-foreground">{dataHora(c.paga_em ?? c.criado_em)}</TableCell>
                <TableCell>{c.metodo ? (ROTULO_DO_METODO[c.metodo] ?? c.metodo) : "—"}</TableCell>
                <TableCell>
                  <PilulaDeStatus tipo="cobranca" status={c.status} />
                </TableCell>
                <TableCell className="text-right tabular-nums">{moeda(c.valor_centavos)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
