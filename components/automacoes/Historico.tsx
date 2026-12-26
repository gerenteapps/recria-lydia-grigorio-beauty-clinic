import Link from "@/components/ui/link";
import { EstadoVazio } from "@/components/layout/EstadoVazio";
import { Badge } from "@/components/ui/badge";
import { ROTULO_DO_PASSO } from "@/lib/automacoes/definicao";
import { diaEHoraSp } from "@/lib/automacoes/renderizar";
import type { StatusDaExecucao, StatusDoPasso, TipoDePasso } from "@/lib/automacoes/tipos";
import type { ExecucaoDoHistorico, PassoDoHistorico } from "@/modulos/automacoes/tipos";

// Histórico das execuções (de uma automação ou de todas): cada uma abre os passos, com a
// prévia do que foi (ou seria, no modo simulação) feito e o erro quando houve.

type Variante = "sucesso" | "secondary" | "aviso" | "erro" | "info";

const STATUS_DA_EXECUCAO: Record<StatusDaExecucao, { texto: string; variante: Variante }> = {
  em_andamento: { texto: "Em andamento", variante: "info" },
  esperando: { texto: "Esperando", variante: "info" },
  concluida: { texto: "Concluída", variante: "sucesso" },
  falhou: { texto: "Falhou", variante: "erro" },
  cancelada: { texto: "Cancelada", variante: "secondary" },
  simulada: { texto: "Simulada", variante: "aviso" },
};

const STATUS_DO_PASSO: Record<StatusDoPasso, { texto: string; variante: Variante }> = {
  executando: { texto: "executando", variante: "info" },
  feito: { texto: "feito", variante: "sucesso" },
  pulado: { texto: "pulado", variante: "secondary" },
  falhou: { texto: "falhou", variante: "erro" },
  incerto: { texto: "incerto", variante: "aviso" },
  esperando: { texto: "esperando", variante: "info" },
  simulado: { texto: "simulado", variante: "aviso" },
};

function textoDoPasso(p: PassoDoHistorico): string | null {
  const r = p.resultado ?? {};
  if (p.status === "esperando" && typeof r.ate === "string") return `Até ${diaEHoraSp(r.ate)}`;
  if (typeof r.texto === "string") return r.texto;
  if (typeof r.para === "string") return `Para ${r.para}`;
  return null;
}

export function Historico({ execucoes, mostrarAutomacao = false }: { execucoes: ExecucaoDoHistorico[]; mostrarAutomacao?: boolean }) {
  if (execucoes.length === 0) {
    return <EstadoVazio icone="history" titulo="Nenhuma execução ainda" texto="Quando o gatilho acontecer com um lead, a execução aparece aqui (no modo simulação, com a prévia do que seria feito)." />;
  }
  return (
    <ul className="flex flex-col gap-2" aria-label="Execuções">
      {execucoes.map((x) => {
        const s = STATUS_DA_EXECUCAO[x.status];
        return (
          <li key={x.id} id={`execucao-${x.id}`}>
            <details className="group rounded-cartao border bg-card">
              <summary className="respiro-cartao-compacto flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <Badge variant={s.variante}>{s.texto}</Badge>
                <span className="font-medium">{x.lead_nome}</span>
                {mostrarAutomacao && <span className="text-muted-foreground">{x.automacao_nome}</span>}
                {x.alerta && <Badge variant="aviso">confira</Badge>}
                <span className="ml-auto text-pequeno text-muted-foreground">{diaEHoraSp(x.iniciada_em)}</span>
              </summary>
              <div className="respiro-cartao-compacto flex flex-col gap-2 border-t text-sm">
                {x.motivo && <p className="text-muted-foreground">{x.motivo}</p>}
                {x.status === "esperando" && x.proximo_em && <p className="text-muted-foreground">Próximo passo em {diaEHoraSp(x.proximo_em)}.</p>}
                {x.passos.length === 0 ? (
                  <p className="text-muted-foreground">Nenhum passo rodou ainda.</p>
                ) : (
                  <ol className="flex flex-col gap-2">
                    {x.passos.map((p) => {
                      const sp = STATUS_DO_PASSO[p.status];
                      const previa = typeof p.resultado?.previa === "string" ? p.resultado.previa : null;
                      const texto = textoDoPasso(p);
                      return (
                        <li key={`${p.indice}-${p.tentativa}`} className="flex flex-col gap-1 rounded-dentro bg-superficie-2 p-2">
                          <p className="flex flex-wrap items-center gap-2">
                            <span className="font-medium">
                              {p.indice + 1}. {ROTULO_DO_PASSO[p.tipo as TipoDePasso] ?? p.tipo}
                            </span>
                            <Badge variant={sp.variante}>{sp.texto}</Badge>
                            {p.tentativa > 1 && <span className="text-pequeno text-muted-foreground">tentativa {p.tentativa}</span>}
                          </p>
                          {texto && <p>{texto}</p>}
                          {previa && previa !== texto && <pre className="font-mono text-pequeno whitespace-pre-wrap text-muted-foreground">{previa}</pre>}
                          {p.erro && <p className="text-erro">{p.erro}</p>}
                        </li>
                      );
                    })}
                  </ol>
                )}
                <p className="text-pequeno text-muted-foreground">
                  <Link href={`/crm/leads/${x.lead_id}`} className="underline underline-offset-4">
                    Abrir o lead
                  </Link>
                  {mostrarAutomacao && (
                    <>
                      {" · "}
                      <Link href={`/automacoes/${x.automacao_id}/historico`} className="underline underline-offset-4">
                        Histórico desta automação
                      </Link>
                    </>
                  )}
                  {` · versão ${x.versao}`}
                </p>
              </div>
            </details>
          </li>
        );
      })}
    </ul>
  );
}
