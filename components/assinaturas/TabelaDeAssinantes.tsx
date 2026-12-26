import Link from "@/components/ui/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EstadoVazio } from "@/components/layout/EstadoVazio";
import { dataCurta } from "@/lib/utils";
import type { Assinatura } from "@/modulos/assinaturas/dal";
import { precoDoPlano } from "@/modulos/assinaturas/status";
import { AcoesDaAssinatura } from "./AcoesDaAssinatura";
import { PilulaDeStatus } from "./PilulaDeStatus";

// Assinantes: cartões no celular, tabela a partir de md. A coluna "Próxima" diz quando a
// AbacatePay cobra de novo ou, no cancelamento de fim de ciclo, até quando o acesso vale.

function proxima(a: Assinatura): string {
  if (a.status === "pendente") return "Aguardando o 1º pagamento";
  if (a.status === "cancelada" || a.status === "encerrada") return a.cancelada_em ? `Cancelada em ${dataCurta(a.cancelada_em)}` : "—";
  if (a.cancel_policy === "NEXT_CYCLE") return a.proxima_cobranca_em ? `Acesso até ${dataCurta(a.proxima_cobranca_em)}` : "Cancela no fim do ciclo";
  return a.proxima_cobranca_em ? `Cobra em ${dataCurta(a.proxima_cobranca_em)}` : "—";
}

export function TabelaDeAssinantes({ assinaturas, podeCancelar, podeCobrar }: { assinaturas: Assinatura[]; podeCancelar: boolean; podeCobrar: boolean }) {
  if (assinaturas.length === 0) {
    return (
      <EstadoVazio
        icone="credit-card"
        titulo="Nenhuma assinatura ainda"
        texto="Escolha um cliente e um plano: o sistema gera o link de pagamento da AbacatePay para você mandar."
        acao={
          podeCobrar ? (
            <Button className="h-11" render={<Link href="/assinaturas/nova" />}>
              <Plus aria-hidden /> Nova assinatura
            </Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <>
      <ul className="flex flex-col gap-2 md:hidden" aria-label="Assinantes">
        {assinaturas.map((a) => (
          <li key={a.id} className="flex flex-col gap-2 rounded-dentro border bg-card p-3" data-testid="assinante">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-medium">{a.cliente?.nome ?? "Cliente"}</p>
                <p className="truncate text-sm text-muted-foreground">{a.plano ? `${a.plano.nome} · ${precoDoPlano(a.plano)}` : "Plano"}</p>
              </div>
              <PilulaDeStatus tipo="assinatura" status={a.status} rotulo={a.cancel_policy === "NEXT_CYCLE" && a.status === "ativa" ? "Ativa até o fim do ciclo" : undefined} />
            </div>
            <p className="text-xs text-muted-foreground">{proxima(a)}</p>
            <AcoesDaAssinatura
              id={a.id}
              status={a.status}
              urlPagamento={a.url_pagamento}
              cliente={a.cliente?.nome ?? "cliente"}
              cancelaNoFimDoCiclo={a.cancel_policy === "NEXT_CYCLE"}
              podeCancelar={podeCancelar}
            />
          </li>
        ))}
      </ul>

      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Cliente</TableHead>
              <TableHead>Plano</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead>Próxima</TableHead>
              <TableHead className="text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {assinaturas.map((a) => (
              <TableRow key={a.id} data-testid="assinante">
                <TableCell className="max-w-56">
                  <p className="truncate font-medium">{a.cliente?.nome ?? "Cliente"}</p>
                  {a.cliente?.email && <p className="truncate text-xs text-muted-foreground">{a.cliente.email}</p>}
                </TableCell>
                <TableCell>
                  <p>{a.plano?.nome ?? "Plano"}</p>
                  {a.plano && <p className="text-xs text-muted-foreground tabular-nums">{precoDoPlano(a.plano)}</p>}
                </TableCell>
                <TableCell>
                  <PilulaDeStatus tipo="assinatura" status={a.status} rotulo={a.cancel_policy === "NEXT_CYCLE" && a.status === "ativa" ? "Ativa até o fim do ciclo" : undefined} />
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{proxima(a)}</TableCell>
                <TableCell>
                  <div className="flex justify-end">
                    <AcoesDaAssinatura
                      id={a.id}
                      status={a.status}
                      urlPagamento={a.url_pagamento}
                      cliente={a.cliente?.nome ?? "cliente"}
                      cancelaNoFimDoCiclo={a.cancel_policy === "NEXT_CYCLE"}
                      podeCancelar={podeCancelar}
                    />
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
