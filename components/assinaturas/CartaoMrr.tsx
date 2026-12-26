import { cn, moeda } from "@/lib/utils";
import type { Mrr } from "@/modulos/assinaturas/dal";

// O card de MRR no padrão das faturas do workspace do ecomflow ("Outstanding · Overdue · Paid"):
// cartões brancos com o rótulo, o número em algarismos tabulares e uma linha de apoio. O MRR soma
// as ativas (mensal × 1, anual ÷ 12, pela v_mrr); a receita é o que entrou no mês.
export function CartaoMrr({ mrr, receitaDoMes }: { mrr: Mrr; receitaDoMes: number }) {
  const itens = [
    { rotulo: "Ativas", valor: mrr.assinantes_ativos, apoio: "com acesso liberado", tom: mrr.assinantes_ativos ? "text-sucesso" : "text-texto" },
    { rotulo: "Em atraso", valor: mrr.assinantes_atrasados, apoio: "cobrança vencida", tom: mrr.assinantes_atrasados ? "text-erro" : "text-texto" },
    { rotulo: "Pendentes", valor: mrr.assinantes_pendentes, apoio: "esperando o 1º pagamento", tom: mrr.assinantes_pendentes ? "text-aviso" : "text-texto" },
  ];
  return (
    <section aria-label="Receita recorrente" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <div className="respiro-cartao col-span-2 flex flex-col justify-between gap-3 rounded-cartao border border-borda bg-superficie shadow-cartao">
        <p className="text-[13px] text-texto-secundario">Receita recorrente (MRR)</p>
        <p className="font-titulos text-[28px] leading-none font-light tracking-[-0.035em] text-texto tabular-nums md:text-[32px]" data-testid="mrr">
          {moeda(mrr.mrr_centavos)}
          <span className="ml-1 text-sm font-normal tracking-normal text-texto-secundario">/mês</span>
        </p>
        <p className="text-xs text-texto-secundario">
          Recebido este mês: <span className="font-medium text-texto tabular-nums">{moeda(receitaDoMes)}</span>
        </p>
      </div>
      {itens.map((item) => (
        <div key={item.rotulo} className={cn("respiro-cartao flex flex-col justify-between gap-2 rounded-cartao border border-borda bg-superficie shadow-cartao", item.rotulo === "Pendentes" && "col-span-2 lg:col-span-1")}>
          <p className="text-[13px] text-texto-secundario">{item.rotulo}</p>
          <p className={cn("text-2xl leading-none font-medium tabular-nums", item.tom)}>{item.valor}</p>
          <p className="text-xs text-texto-secundario">{item.apoio}</p>
        </div>
      ))}
    </section>
  );
}
