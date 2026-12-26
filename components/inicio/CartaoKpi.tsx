import { CartaoKpi as Cartao } from "@/components/ui/cartao-kpi";
import type { IntervaloDoPeriodo } from "@/lib/inicio/periodo";
import { variacao } from "@/lib/inicio/periodo";
import type { KpiDoPainel } from "@/modulos/tipos";

const TOM_DO_DETALHE = { erro: "text-erro", sucesso: "text-sucesso", neutro: "text-texto-secundario" } as const;

// Um número do Início no cartão branco do workspace: a variação contra o período anterior em
// verde (melhorou) ou vermelho (piorou), com a comparação por extenso para o leitor de tela.
export function NumeroDoInicio({ kpi, intervalo }: { kpi: KpiDoPainel; intervalo: IntervaloDoPeriodo }) {
  // zero contra zero não é variação: some (como um período sem movimento)
  const v = kpi.atual !== undefined && !(kpi.atual === 0 && !kpi.anterior) ? variacao(kpi.atual, kpi.anterior) : null;
  const melhorou = v && v.direcao !== "neutra" ? (v.direcao === "alta") === (kpi.sentido !== "menos") : null;
  return (
    <Cartao
      rotulo={kpi.doPeriodo ? `${kpi.rotulo} · ${intervalo.rotulo}` : kpi.rotulo}
      valor={kpi.valor}
      href={kpi.href}
      variacao={
        v
          ? {
              texto: (
                <>
                  {v.texto}
                  <span className="sr-only"> {kpi.doPeriodo ? intervalo.comparacao : `desde o começo do período (${intervalo.rotulo})`}</span>
                </>
              ),
              direcao: v.direcao,
              tom: melhorou === null ? "neutro" : melhorou ? "sucesso" : "erro",
            }
          : undefined
      }
      detalhe={kpi.detalhe ? <span className={TOM_DO_DETALHE[kpi.detalhe.tom]}>{kpi.detalhe.texto}</span> : undefined}
      serie={kpi.serie}
      rotuloDaSerie={kpi.descricaoDaSerie ? `Gráfico: ${kpi.descricaoDaSerie}` : undefined}
    />
  );
}
