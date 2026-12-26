"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { respostasDaCaixa } from "@/lib/crm/card";
import { fotoVelha } from "@/lib/whatsapp/contato";
import { atualizarFotoDoLead } from "@/modulos/crm/conversa";
import type { FichaDoLead } from "@/modulos/crm/dal";
import type { PessoaDaEquipe } from "../campos";
import { CabecalhoDoCard } from "./CabecalhoDoCard";
import { ConversaDoCard } from "./ConversaDoCard";
import { PainelDoCard } from "./PainelDoCard";
import type { AbaDoPainel } from "./tipos";

// O card do lead em página inteira, no padrão do Venttur (LeadChat): o topo em duas linhas, a conversa
// no meio (só ela rola) e o painel à direita (lg+: 360 px, xl: 400 px). Abaixo de lg o painel vira um
// Sheet aberto por Perfil ou Nota. O painel aberto e a aba ficam no localStorage, como no Venttur.
// data-tela-cheia: o Shell tira o respiro e o limite de largura desta página.

const ABAS: readonly AbaDoPainel[] = ["notas", "perfil", "ia", "historico"];
const CHAVE = "card-do-lead:painel";
const TELA_LARGA = "(min-width: 64rem)";

type Preferencia = { aberto: boolean; aba: AbaDoPainel };
const MUDOU = "card-do-lead:preferencia";

function lerPreferencia(texto: string | null): Preferencia | null {
  try {
    const v = JSON.parse(texto ?? "null") as { aberto?: unknown; aba?: unknown } | null;
    if (!v || typeof v !== "object") return null;
    return { aberto: v.aberto !== false, aba: ABAS.includes(v.aba as AbaDoPainel) ? (v.aba as AbaDoPainel) : "notas" };
  } catch {
    return null;
  }
}

function gravarPreferencia(p: Preferencia) {
  try {
    window.localStorage.setItem(CHAVE, JSON.stringify(p));
    window.dispatchEvent(new Event(MUDOU));
  } catch {
    // sem armazenamento (aba anônima): só não lembra
  }
}

/** O texto guardado (null no servidor e sem armazenamento); muda com outra aba ou com o gravar daqui. */
function usePreferencia(): Preferencia | null {
  const texto = useSyncExternalStore(
    (avisar) => {
      window.addEventListener("storage", avisar);
      window.addEventListener(MUDOU, avisar);
      return () => {
        window.removeEventListener("storage", avisar);
        window.removeEventListener(MUDOU, avisar);
      };
    },
    () => {
      try {
        return window.localStorage.getItem(CHAVE);
      } catch {
        return null;
      }
    },
    () => null,
  );
  return useMemo(() => lerPreferencia(texto), [texto]);
}

function useTelaLarga(): boolean {
  return useSyncExternalStore(
    (avisar) => {
      const m = window.matchMedia(TELA_LARGA);
      m.addEventListener("change", avisar);
      return () => m.removeEventListener("change", avisar);
    },
    () => window.matchMedia(TELA_LARGA).matches,
    () => true,
  );
}

export function CardDoLead({
  ficha,
  equipe,
  usuario,
  podeEscrever,
  podeApagar,
  podeConfigurarWhatsapp,
  agoraIso,
  voltarPara,
  abaInicial,
}: {
  ficha: FichaDoLead;
  equipe: PessoaDaEquipe[];
  usuario: { id: string; papel: string };
  podeEscrever: boolean;
  podeApagar: boolean;
  podeConfigurarWhatsapp: boolean;
  agoraIso: string;
  voltarPara: string;
  /** ?aba= (notas, perfil, ia, historico) abre o painel nela; conversa e o resto só mostram o card. */
  abaInicial: string | null;
}) {
  const { lead } = ficha;
  const router = useRouter();
  const agora = useMemo(() => new Date(agoraIso), [agoraIso]);
  const larga = useTelaLarga();
  const pedida = ABAS.includes(abaInicial as AbaDoPainel) ? (abaInicial as AbaDoPainel) : null;
  const preferencia = usePreferencia();
  // o que a pessoa fez nesta visita vence o ?aba= e o guardado; lg+: o painel começa aberto (ou como
  // ficou da última vez); no celular, o Sheet só abre pedido (Perfil, Nota ou ?aba=)
  const [abaEscolhida, setAba] = useState<AbaDoPainel | null>(pedida);
  const [abertoEscolhido, setPainelAberto] = useState<boolean | null>(pedida ? true : null);
  const [sheetEscolhido, setSheetAberto] = useState<boolean | null>(null);
  const aba = abaEscolhida ?? preferencia?.aba ?? "notas";
  const painelAberto = abertoEscolhido ?? preferencia?.aberto ?? true;
  const sheetAberto = sheetEscolhido ?? (pedida !== null && !larga);
  const focarNota = useRef(false);
  const nomes = useMemo(() => Object.fromEntries(equipe.map((p) => [p.id, p.nome])), [equipe]);

  // a foto do WhatsApp com mais de 7 dias (ou nunca buscada) é conferida ao abrir o card
  const conferida = useRef(false);
  useEffect(() => {
    if (conferida.current || !lead.telefone || !fotoVelha(lead.foto_buscada_em)) return;
    conferida.current = true;
    atualizarFotoDoLead(lead.id, true)
      .then((r) => {
        if (r.ok && r.mudou) router.refresh();
      })
      .catch(() => {});
  }, [lead.id, lead.telefone, lead.foto_buscada_em, router]);

  // a Nota abre o painel na aba Notas e põe o cursor no campo: no computador por este efeito (o
  // painel pode já estar aberto nessa aba, então conta o pedido); no Sheet, pelo foco inicial dele
  const [pedidosDeNota, setPedidosDeNota] = useState(0);
  useEffect(() => {
    if (!pedidosDeNota || !larga) return;
    const t = window.setTimeout(() => document.getElementById(`nota-${lead.id}`)?.focus(), 0);
    return () => window.clearTimeout(t);
  }, [pedidosDeNota, larga, lead.id]);

  const trocarAba = useCallback(
    (nova: AbaDoPainel) => {
      setAba(nova);
      gravarPreferencia({ aberto: painelAberto, aba: nova });
    },
    [painelAberto],
  );

  const abrirPainel = useCallback(
    (nova: AbaDoPainel, comFoco = false) => {
      if (!larga) {
        focarNota.current = comFoco;
        setAba(nova);
        setSheetAberto(true);
        return;
      }
      if (comFoco) setPedidosDeNota((n) => n + 1);
      // no computador, Perfil com o painel já nessa aba fecha o painel (como o Venttur)
      const fechar = painelAberto && aba === nova && !comFoco;
      setAba(nova);
      setPainelAberto(!fechar);
      gravarPreferencia({ aberto: !fechar, aba: nova });
    },
    [larga, painelAberto, aba],
  );

  const propsDoPainel = { ficha, aba, aoTrocarAba: trocarAba, usuario, podeEscrever, podeApagar, podeConfigurarIa: podeConfigurarWhatsapp, agora };

  return (
    <div
      data-tela-cheia
      data-testid="card-do-lead"
      className="flex h-[calc(100dvh-7rem-1px-env(safe-area-inset-bottom))] min-h-[30rem] w-full md:h-[calc(100dvh-3.5rem)]"
    >
      <div className="@container/card flex min-w-0 flex-1 flex-col">
        <CabecalhoDoCard
          lead={lead}
          funis={ficha.funis}
          equipe={equipe}
          usuario={usuario}
          podeEscrever={podeEscrever}
          iaDaEmpresaLigada={ficha.iaDaEmpresaLigada}
          agora={agora}
          voltarPara={voltarPara}
          aoAbrirPainel={abrirPainel}
        />
        <ConversaDoCard
          className="flex-1"
          leadId={lead.id}
          podeEscrever={podeEscrever}
          nomes={nomes}
          respostas={respostasDaCaixa(ficha.respostasRapidas)}
          podeEditarRespostas={podeConfigurarWhatsapp}
        />
      </div>

      {larga && painelAberto ? (
        <aside aria-label="Painel do lead" className="flex w-[340px] shrink-0 flex-col border-l border-borda bg-superficie 2xl:w-[400px]" data-testid="painel-do-lead">
          <PainelDoCard {...propsDoPainel} aoFechar={() => {
            setPainelAberto(false);
            gravarPreferencia({ aberto: false, aba });
          }} />
        </aside>
      ) : null}

      {!larga ? (
        <Sheet open={sheetAberto} onOpenChange={setSheetAberto}>
          <SheetContent
            side="right"
            className="flex flex-col p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md"
            data-testid="painel-do-lead"
            initialFocus={() => {
              if (!focarNota.current) return true;
              focarNota.current = false;
              return document.getElementById(`nota-${lead.id}`) ?? true;
            }}
          >
            <SheetHeader className="border-b border-borda px-4 pt-4 pb-3 pr-14">
              <SheetTitle className="truncate">{lead.nome}</SheetTitle>
              <SheetDescription className="sr-only">Notas, perfil, IA e histórico do lead.</SheetDescription>
            </SheetHeader>
            <PainelDoCard {...propsDoPainel} />
          </SheetContent>
        </Sheet>
      ) : null}
    </div>
  );
}
