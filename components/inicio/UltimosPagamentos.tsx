import Link from "@/components/ui/link";
import { ArrowRight, Wallet } from "lucide-react";
import { EstadoVazio } from "@/components/layout/EstadoVazio";
import type { PagamentoResumido } from "@/modulos/tipos";
import { dataCurta, iniciais, moeda } from "@/lib/utils/formatos";
import { cn } from "@/lib/utils";

function corDoStatus(status: string): string {
  const s = status.toLowerCase();
  if (/pag|confirm|ativ/.test(s)) return "bg-sucesso/10 text-sucesso-texto";
  if (/pend|aguard/.test(s)) return "bg-aviso/10 text-aviso-texto";
  if (/venc|atras|falh|cancel|reemb/.test(s)) return "bg-erro/10 text-erro-texto";
  return "bg-superficie-2 text-texto-secundario";
}

// "Últimos pagamentos": as 5 cobranças mais recentes do módulo Assinaturas, com o valor em
// algarismos tabulares e a pílula de status (o texto acompanha a cor).
export function UltimosPagamentos({ pagamentos, disponivel }: { pagamentos: PagamentoResumido[]; disponivel: boolean }) {
  return (
    <section aria-labelledby="titulo-pagamentos" className="respiro-cartao flex flex-col rounded-cartao border border-borda bg-superficie shadow-cartao">
      <header className="flex items-center justify-between gap-3">
        <h2 id="titulo-pagamentos" className="flex items-center gap-2 text-[15px] font-medium text-texto">
          <Wallet className="size-4 text-texto-secundario" aria-hidden /> Últimos pagamentos
        </h2>
        {disponivel && (
          <Link href="/assinaturas/cobrancas" className="inline-flex min-h-6 items-center gap-1 text-xs font-medium text-primario-texto underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anel-foco rounded-sm">
            Ver cobranças <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        )}
      </header>
      {!disponivel ? (
        <EstadoVazio compacto className="mt-3" icone="wallet" titulo="Cobranças aparecem aqui" texto="Com o módulo Assinaturas ligado, os PIX e cartões recebidos pela AbacatePay entram nesta lista." />
      ) : pagamentos.length === 0 ? (
        <EstadoVazio compacto className="mt-3" icone="receipt" titulo="Nenhum pagamento ainda" texto="Quando o primeiro assinante pagar, ele aparece aqui." />
      ) : (
        <ul className="mt-2 divide-y divide-borda">
          {pagamentos.map((p) => {
            const linha = (
              <>
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-superficie-2 text-[11px] font-medium text-texto-secundario" aria-hidden>
                  {iniciais(p.cliente)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-texto">{p.cliente}</span>
                  <span className="block text-xs text-texto-secundario">{dataCurta(p.data)}</span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <span className="text-sm font-medium text-texto tabular-nums">{moeda(p.valor_centavos)}</span>
                  <span className={cn("inline-flex h-5 items-center rounded-selo px-2 text-[11px] font-medium first-letter:uppercase", corDoStatus(p.status))}>{p.status}</span>
                </span>
              </>
            );
            return (
              <li key={p.id}>
                {p.href ? (
                  <Link href={p.href} className="-mx-2 flex min-h-12 items-center gap-3 rounded-dentro px-2 py-2 transition-colors duration-(--dur-cor) hover:bg-superficie-2">
                    {linha}
                  </Link>
                ) : (
                  <div className="flex min-h-12 items-center gap-3 py-2">{linha}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
