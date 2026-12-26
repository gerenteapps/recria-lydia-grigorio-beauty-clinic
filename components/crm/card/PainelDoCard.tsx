"use client";

import { useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { Bot, Pause, Power, PowerOff, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { estadoDaIaNoLead } from "@/lib/crm/card";
import { dataHora } from "@/lib/utils/formatos";
import { alterarIaNoLead, type ModoDaIaNoLead } from "@/modulos/crm/conversa";
import type { FichaDoLead, Lead, TurnoDaIa } from "@/modulos/crm/dal";
import { LinhaDoTempo } from "../LinhaDoTempo";
import { NotasDoLead } from "../NotasDoLead";
import { PerfilDoLead } from "./PerfilDoLead";
import type { AbaDoPainel } from "./tipos";

// O painel do card (à direita no computador, num Sheet no celular), como o LeadSidebar do Venttur:
// Notas (com o total), Perfil, IA e Histórico (a linha do tempo do lead; o nome curto cabe nos 340 px).

export function PainelDoCard({
  ficha,
  aba,
  aoTrocarAba,
  usuario,
  podeEscrever,
  podeApagar,
  podeConfigurarIa,
  agora,
  aoFechar,
}: {
  ficha: FichaDoLead;
  aba: AbaDoPainel;
  aoTrocarAba: (aba: AbaDoPainel) => void;
  usuario: { id: string; papel: string };
  podeEscrever: boolean;
  podeApagar: boolean;
  podeConfigurarIa: boolean;
  agora: Date;
  /** No computador, o X que fecha o painel (no Sheet, o próprio Sheet fecha). */
  aoFechar?: () => void;
}) {
  const { lead, notas, eventos } = ficha;
  return (
    <Tabs value={aba} onValueChange={(v) => aoTrocarAba(v as AbaDoPainel)} className="flex min-h-0 flex-1 flex-col gap-0">
      <div className="flex items-center gap-1 border-b border-borda px-3 pt-1">
        <TabsList variant="line" className="rolagem-sem-barra min-w-0 flex-1 justify-start gap-0.5">
          <TabsTrigger value="notas" className="flex-none px-2.5">
            Notas ({notas.length})
          </TabsTrigger>
          <TabsTrigger value="perfil" className="flex-none px-2.5">
            Perfil
          </TabsTrigger>
          <TabsTrigger value="ia" className="flex-none px-2.5">
            IA
          </TabsTrigger>
          <TabsTrigger value="historico" className="flex-none px-2.5">
            Histórico
          </TabsTrigger>
        </TabsList>
        {aoFechar ? (
          <Button type="button" variant="ghost" size="icon" className="size-9 shrink-0" aria-label="Fechar o painel" title="Fechar o painel" onClick={aoFechar}>
            <X aria-hidden />
          </Button>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <TabsContent value="notas">
          <NotasDoLead leadId={lead.id} notas={notas} usuarioId={usuario.id} ehAdmin={usuario.papel === "admin"} podeEscrever={podeEscrever} agora={agora} />
        </TabsContent>
        <TabsContent value="perfil">
          <PerfilDoLead lead={lead} podeEscrever={podeEscrever} podeApagar={podeApagar} />
        </TabsContent>
        <TabsContent value="ia">
          <PainelDaIa lead={lead} turnos={ficha.turnosDaIa} iaDaEmpresaLigada={ficha.iaDaEmpresaLigada} podeEscrever={podeEscrever} podeConfigurarIa={podeConfigurarIa} agora={agora} />
        </TabsContent>
        <TabsContent value="historico">
          <LinhaDoTempo eventos={eventos} agora={agora} />
        </TabsContent>
      </div>
    </Tabs>
  );
}

const SITUACAO_DO_TURNO: Record<string, string> = {
  pensando: "Pensando",
  respondeu: "Respondeu",
  passou_para_humano: "Passou para a equipe",
  pulou: "Não respondeu",
  erro: "Deu erro",
};

const dolar = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 });

function PainelDaIa({
  lead,
  turnos,
  iaDaEmpresaLigada,
  podeEscrever,
  podeConfigurarIa,
  agora,
}: {
  lead: Lead;
  turnos: TurnoDaIa[];
  iaDaEmpresaLigada: boolean;
  podeEscrever: boolean;
  podeConfigurarIa: boolean;
  agora: Date;
}) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const ia = estadoDaIaNoLead(lead, iaDaEmpresaLigada, agora);
  const mudar = (modo: ModoDaIaNoLead, sucesso: string) =>
    iniciar(async () => {
      const r = await alterarIaNoLead(lead.id, modo);
      if (!r.ok) toast.error(r.erro);
      else {
        toast.success(sucesso);
        router.refresh();
      }
    });
  const pode = podeEscrever && iaDaEmpresaLigada && !pendente;
  return (
    <div className="flex flex-col gap-5" data-testid="painel-da-ia">
      <div className="flex items-start gap-3 rounded-cartao border border-borda p-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-destaque-suave text-primario-texto" aria-hidden>
          <Bot className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="font-medium text-texto">{ia.rotulo}</p>
          <p className="text-sm text-texto-secundario">
            {!iaDaEmpresaLigada
              ? "A IA está desligada para todos os contatos."
              : lead.ia_desligada
                ? "A IA não responde este contato até alguém ligar de novo."
                : ia.ligada
                  ? "A IA responde este contato. Quando alguém da equipe responde, ela pausa por 12 horas."
                  : "A IA volta a responder sozinha quando a pausa acabar."}
          </p>
          {!iaDaEmpresaLigada && podeConfigurarIa ? (
            <Link href="/configuracoes/whatsapp" className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-primario-texto underline-offset-4 hover:underline">
              Ligar a IA em Configurações › WhatsApp
            </Link>
          ) : null}
        </div>
      </div>

      {podeEscrever && iaDaEmpresaLigada ? (
        <div className="flex flex-wrap gap-2">
          {!ia.ligada ? (
            <Button type="button" className="h-11 px-4" disabled={!pode} onClick={() => mudar("ligar", "A IA volta a responder este contato.")}>
              <Power aria-hidden /> Devolver para a IA
            </Button>
          ) : (
            <Button type="button" variant="outline" className="h-11 px-4" disabled={!pode} onClick={() => mudar("pausar_1h", "A IA pausou por 1 hora neste contato.")}>
              <Pause aria-hidden /> Pausar 1 h
            </Button>
          )}
          {!lead.ia_desligada ? (
            <Button type="button" variant="outline" className="h-11 px-4" disabled={!pode} onClick={() => mudar("desligar", "A IA não responde mais este contato.")}>
              <PowerOff aria-hidden /> Desligar aqui
            </Button>
          ) : null}
        </div>
      ) : null}

      <section aria-labelledby={`turnos-${lead.id}`} className="flex flex-col gap-2">
        <h3 id={`turnos-${lead.id}`} className="rotulo text-texto-secundario">
          O que a IA fez aqui
        </h3>
        {!podeConfigurarIa ? (
          <p className="text-sm text-texto-secundario">Só quem configura o WhatsApp vê o que a IA fez.</p>
        ) : turnos.length === 0 ? (
          <p className="text-sm text-texto-secundario">A IA ainda não respondeu este contato.</p>
        ) : (
          <ol className="flex flex-col divide-y divide-borda rounded-cartao border border-borda" data-testid="turnos-da-ia">
            {turnos.map((t) => (
              <li key={t.id} className="flex flex-col gap-0.5 px-3 py-2.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-texto">{SITUACAO_DO_TURNO[t.status] ?? t.status}</span>
                  <span className="text-xs text-texto-secundario tabular-nums">{dataHora(t.criado_em)}</span>
                </div>
                {t.motivo ? <p className="text-texto-secundario">{t.motivo}</p> : null}
                {Number(t.custo_usd) > 0 ? <p className="text-xs text-texto-secundario tabular-nums">Custo: {dolar.format(Number(t.custo_usd))}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
