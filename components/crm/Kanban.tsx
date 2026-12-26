"use client";

import { useMemo, useOptimistic, useState, useTransition } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { EstadoVazio } from "@/components/layout/EstadoVazio";
import { moverLead } from "@/modulos/crm/acoes";
import type { Etapa, Lead } from "@/modulos/crm/dal";
import { cn } from "@/lib/utils";
import { CartaoDoLead } from "./CartaoDoLead";
import { ColunaDoFunil } from "./ColunaDoFunil";
import { hrefDoCard } from "@/lib/crm/card";
import { comParametros } from "./campos";
import { MoverPara } from "./MoverPara";

type Movimento = { leadId: string; etapaId: string };

// Kanban do CRM. Desktop (≥ md): colunas lado a lado com rolagem horizontal e arrastar-e-soltar.
// Celular: seletor de etapa (chips com contagem) + a lista daquela etapa; troca de etapa pelo
// "Mover para" (Sheet). O movimento é otimista; o servidor (RPC mover_lead) confirma e a página
// se atualiza pelo revalidatePath da ação.
export function Kanban({ etapas, leads, podeEscrever, agoraIso }: { etapas: Etapa[]; leads: Lead[]; podeEscrever: boolean; agoraIso: string }) {
  const caminho = usePathname();
  const parametros = useSearchParams();
  const agora = useMemo(() => new Date(agoraIso), [agoraIso]);
  const [pendente, iniciar] = useTransition();
  const [emMovimento, setEmMovimento] = useState<string | null>(null);
  const [leadParaMover, setLeadParaMover] = useState<Lead | null>(null);
  const [etapaNoCelular, setEtapaNoCelular] = useState<string | null>(null);
  const [otimistas, aplicar] = useOptimistic(leads, (atuais: Lead[], m: Movimento) =>
    atuais.map((l) => (l.id === m.leadId ? { ...l, etapa_id: m.etapaId, etapa_desde: new Date().toISOString() } : l)),
  );

  const colunas = useMemo(
    () =>
      etapas.map((etapa) => {
        const daEtapa = otimistas.filter((l) => l.etapa_id === etapa.id);
        return { etapa, leads: daEtapa, valor: daEtapa.reduce((s, l) => s + (Number(l.valor_estimado_centavos) || 0), 0) };
      }),
    [etapas, otimistas],
  );
  const etapaVisivel = etapaNoCelular && etapas.some((e) => e.id === etapaNoCelular) ? etapaNoCelular : etapas[0]?.id;

  function mover(leadId: string, etapaId: string) {
    const lead = otimistas.find((l) => l.id === leadId);
    const destino = etapas.find((e) => e.id === etapaId);
    if (!lead || !destino || lead.etapa_id === etapaId || !podeEscrever) return;
    setEmMovimento(leadId);
    iniciar(async () => {
      aplicar({ leadId, etapaId });
      const r = await moverLead(leadId, etapaId);
      setEmMovimento(null);
      if (r.ok) toast.success(`${lead.nome} foi para ${destino.nome}.`);
      else toast.error(r.erro);
    });
  }

  if (etapas.length === 0) {
    return <EstadoVazio icone="kanban" titulo="Este funil não tem etapas" texto="Peça a quem administra para criar as etapas em Funis e etapas." />;
  }

  return (
    <div aria-busy={pendente || undefined}>
      {/* Celular: escolha da etapa */}
      <nav aria-label="Etapas do funil" className="-mx-4 mb-3 overflow-x-auto px-4 md:hidden">
        <ul className="flex w-max gap-2">
          {colunas.map(({ etapa, leads: daEtapa }) => {
            const ativa = etapa.id === etapaVisivel;
            return (
              <li key={etapa.id}>
                <button
                  type="button"
                  aria-pressed={ativa}
                  onClick={() => setEtapaNoCelular(etapa.id)}
                  className={cn("inline-flex min-h-11 items-center gap-2 rounded-chip border px-4 text-sm font-medium transition-colors duration-(--dur-cor)", ativa ? "border-destaque-suave-borda bg-destaque-suave text-texto" : "border-borda bg-superficie text-texto-secundario")}
                >
                  {etapa.nome}
                  <span className="text-xs tabular-nums">{daEtapa.length}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="-mx-4 overflow-x-auto px-4 pb-4 md:mx-0 md:px-0">
        <div className="flex gap-3 md:w-max">
          {colunas.map(({ etapa, leads: daEtapa, valor }) => (
            <div key={etapa.id} className={cn("w-full md:block md:w-auto", etapa.id === etapaVisivel ? "block" : "hidden")}>
              <ColunaDoFunil etapa={etapa} total={daEtapa.length} valorCentavos={valor} aceitaSoltar={podeEscrever} aoSoltar={(leadId) => mover(leadId, etapa.id)}>
                {daEtapa.length === 0 ? (
                  <p className="grid min-h-20 place-items-center rounded-dentro border border-dashed border-borda-forte px-3 text-center text-xs text-texto-secundario">
                    {podeEscrever ? "Nenhum lead aqui. Arraste um cartão para esta etapa." : "Nenhum lead aqui."}
                  </p>
                ) : (
                  daEtapa.map((lead) => (
                    <CartaoDoLead
                      key={lead.id}
                      lead={lead}
                      href={hrefDoCard(lead.id, comParametros(caminho, parametros, { lead: null, aba: null }))}
                      agora={agora}
                      arrastavel={podeEscrever}
                      movendo={emMovimento === lead.id}
                      aoPedirMover={podeEscrever ? () => setLeadParaMover(lead) : undefined}
                    />
                  ))
                )}
              </ColunaDoFunil>
            </div>
          ))}
        </div>
      </div>

      {leadParaMover && (
        <MoverPara
          aberto
          aoMudarAberto={(aberto) => {
            if (!aberto) setLeadParaMover(null);
          }}
          etapas={etapas}
          etapaAtualId={leadParaMover.etapa_id}
          nomeDoLead={leadParaMover.nome}
          aoEscolher={(etapaId) => mover(leadParaMover.id, etapaId)}
        />
      )}
    </div>
  );
}
