"use client";

import { Fragment, useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { Loader2, Paperclip, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { chaveDoDia, rotuloDoDia } from "@/lib/crm/card";
import { criarClienteDoNavegador } from "@/lib/supabase/client";
import { enviarAnexoNoWhatsapp, enviarMensagemNoWhatsapp, estadoDaConversa, marcarConversaComoLida, prepararAnexoNoWhatsapp } from "@/modulos/crm/conversa";
import { BolhaDaMensagem, PilulaDaConversa } from "./BolhaDaMensagem";
import { GravadorDeAudio } from "./GravadorDeAudio";
import { RespostasRapidas } from "./RespostasRapidas";
import { ARQUIVOS_ACEITOS, COLUNAS_DA_MENSAGEM, type MensagemDoCard } from "./tipos";

// O meio do card do lead (no padrão do Venttur): a conversa do WhatsApp ao vivo (Realtime pela RLS de
// quem vê, e uma conferida a cada 20 s com a aba à vista), no fundo próprio, agrupada por dia (Hoje,
// Ontem, dd/mm/aaaa), e a caixa: respostas rápidas, clipe, texto e microfone (que vira enviar quando
// há texto). A resposta de uma pessoa pausa a IA neste contato por 12 h (o gatilho da 0010).

type Estado = Awaited<ReturnType<typeof estadoDaConversa>>;

export function ConversaDoCard({
  leadId,
  podeEscrever,
  nomes,
  respostas,
  podeEditarRespostas,
  className,
}: {
  leadId: string;
  podeEscrever: boolean;
  /** usuario.id → nome (quem respondeu pelo CRM). */
  nomes: Readonly<Record<string, string>>;
  respostas: string[];
  podeEditarRespostas: boolean;
  className?: string;
}) {
  const [mensagens, setMensagens] = useState<MensagemDoCard[] | null>(null);
  const [estado, setEstado] = useState<Estado | null>(null);
  const [texto, setTexto] = useState("");
  const [pendente, iniciar] = useTransition();
  const [subindo, setSubindo] = useState(false);
  const fim = useRef<HTMLDivElement>(null);
  const arquivo = useRef<HTMLInputElement>(null);
  const caixa = useRef<HTMLTextAreaElement>(null);

  const juntar = useCallback((m: MensagemDoCard) => {
    setMensagens((atual) => {
      const lista = atual ?? [];
      const i = lista.findIndex((x) => x.id === m.id);
      const nova = i >= 0 ? lista.map((x) => (x.id === m.id ? m : x)) : [...lista, m];
      return nova.sort((a, b) => a.criado_em.localeCompare(b.criado_em));
    });
  }, []);

  const recarregar = useCallback(async () => {
    const { data } = await criarClienteDoNavegador().from("mensagem").select(COLUNAS_DA_MENSAGEM).eq("lead_id", leadId).order("criado_em", { ascending: false }).limit(80);
    if (data) setMensagens((data as MensagemDoCard[]).reverse());
  }, [leadId]);

  useEffect(() => {
    const supabase = criarClienteDoNavegador();
    let vivo = true;
    let canal: ReturnType<typeof supabase.channel> | null = null;
    void supabase
      .from("mensagem")
      .select(COLUNAS_DA_MENSAGEM)
      .eq("lead_id", leadId)
      .order("criado_em", { ascending: false })
      .limit(80)
      .then(({ data }) => {
        if (vivo) setMensagens(((data ?? []) as MensagemDoCard[]).reverse());
      });
    void estadoDaConversa(leadId).then((e) => vivo && setEstado(e));
    void marcarConversaComoLida(leadId);
    void (async () => {
      // o canal entra COM o token da pessoa (sem ele a assinatura nasce anon e a RLS recusa; 09/12)
      const { data } = await supabase.auth.getSession();
      if (data.session) await supabase.realtime.setAuth(data.session.access_token);
      if (!vivo) return;
      canal = supabase
        .channel(`card-${leadId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "mensagem", filter: `lead_id=eq.${leadId}` }, (p) => {
          const m = p.new as MensagemDoCard;
          if (!m?.id) return;
          juntar(m);
          if (p.eventType === "INSERT" && m.direcao === "entrada") void marcarConversaComoLida(leadId);
        })
        .subscribe();
    })();
    const relogio = setInterval(() => {
      if (document.visibilityState === "visible") void recarregar();
    }, 20_000);
    return () => {
      vivo = false;
      clearInterval(relogio);
      if (canal) void supabase.removeChannel(canal);
    };
  }, [leadId, juntar, recarregar]);

  useEffect(() => {
    fim.current?.scrollIntoView({ block: "end" });
  }, [mensagens?.length]);

  const podeMandar = podeEscrever && !!estado?.configurado && !!estado?.temTelefone;

  function enviar() {
    const t = texto.trim();
    if (!t || !podeMandar) return;
    iniciar(async () => {
      const r = await enviarMensagemNoWhatsapp(leadId, t);
      if (r.ok) setTexto("");
      else toast.error(r.erro);
      await recarregar();
    });
  }

  async function subir(conteudo: Blob, mime: string, nome: string, comoVoz: boolean) {
    const p = await prepararAnexoNoWhatsapp(leadId, mime, conteudo.size);
    if (!p.ok) {
      toast.error(p.erro);
      return;
    }
    const { error } = await criarClienteDoNavegador().storage.from("whatsapp").uploadToSignedUrl(p.caminho, p.token, conteudo, { contentType: mime });
    if (error) {
      toast.error("Não deu para subir o arquivo.");
      return;
    }
    const r = await enviarAnexoNoWhatsapp(leadId, p.caminho, nome, mime, comoVoz ? "" : texto, comoVoz);
    if (r.ok && !comoVoz) setTexto("");
    if (!r.ok) toast.error(r.erro);
    await recarregar();
  }

  async function anexar(f: File) {
    if (!podeMandar) return;
    setSubindo(true);
    try {
      await subir(f, f.type, f.name, false);
    } finally {
      setSubindo(false);
      if (arquivo.current) arquivo.current.value = "";
    }
  }

  let diaAnterior = "";
  return (
    <section aria-label="Conversa do WhatsApp" className={cn("flex min-h-0 flex-col", className)} data-testid="conversa-do-lead">
      {estado && !estado.configurado ? (
        <p className="border-b border-borda bg-superficie-2/60 px-4 py-2 text-sm text-texto-secundario">
          O WhatsApp deste sistema ainda não está ligado.{" "}
          <Link href="/configuracoes/whatsapp" className="font-medium text-primario-texto underline-offset-4 hover:underline">
            Ver em Configurações › WhatsApp
          </Link>
        </p>
      ) : estado && !estado.conectado ? (
        <p className="border-b border-aviso/40 bg-aviso/10 px-4 py-2 text-sm text-aviso-texto">
          O número está desconectado: as mensagens não saem nem chegam até alguém conectar pelo QR code em{" "}
          <Link href="/configuracoes/whatsapp" className="font-medium underline underline-offset-4">
            Configurações › WhatsApp
          </Link>
          .
        </p>
      ) : null}

      {/* o desenho fica no invólucro parado e as mensagens rolam por cima (dentro da área que rola,
          ele só cobria o topo e sumia na conversa longa, rolada até o fim) */}
      <div className="fundo-da-conversa flex min-h-0 flex-1 flex-col">
        <div role="log" aria-live="polite" aria-label="Mensagens do WhatsApp" className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 py-4 md:px-6">
          {mensagens === null ? (
            <p className="m-auto inline-flex items-center gap-2 rounded-selo bg-superficie/90 px-3 py-1.5 text-sm text-texto-secundario">
              <Loader2 className="size-4 animate-spin" aria-hidden /> Carregando a conversa…
            </p>
          ) : mensagens.length === 0 ? (
            <p className="m-auto rounded-selo bg-superficie/90 px-3 py-1.5 text-sm text-texto-secundario">Nenhuma mensagem ainda.</p>
          ) : (
            mensagens.map((m) => {
              const dia = chaveDoDia(m.enviada_em ?? m.criado_em);
              const novoDia = dia !== diaAnterior;
              diaAnterior = dia;
              return (
                <Fragment key={m.id}>
                  {novoDia ? <PilulaDaConversa texto={rotuloDoDia(m.enviada_em ?? m.criado_em)} testId="dia-da-conversa" /> : null}
                  <BolhaDaMensagem m={m} nomes={nomes} />
                </Fragment>
              );
            })
          )}
          <div ref={fim} />
        </div>
      </div>

      {podeEscrever ? (
        <div className="flex flex-col gap-2 border-t border-borda bg-superficie px-3 pt-2 pb-3 md:px-4">
          <RespostasRapidas
            respostas={respostas}
            podeEditar={podeEditarRespostas}
            desabilitado={!podeMandar}
            aoEscolher={(r) => {
              setTexto((t) => (t.trim() ? `${t.trimEnd()} ${r}` : r));
              caixa.current?.focus();
            }}
          />
          {estado && !estado.temTelefone ? <p className="text-sm text-texto-secundario">Este lead não tem telefone. Coloque um no Perfil para conversar pelo WhatsApp.</p> : null}
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              enviar();
            }}
          >
            <input ref={arquivo} type="file" accept={ARQUIVOS_ACEITOS} className="sr-only" id={`anexo-${leadId}`} onChange={(e) => e.target.files?.[0] && void anexar(e.target.files[0])} disabled={!podeMandar || subindo} />
            <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label="Mandar um arquivo" disabled={!podeMandar || subindo} onClick={() => arquivo.current?.click()}>
              {subindo ? <Loader2 className="animate-spin" aria-hidden /> : <Paperclip aria-hidden />}
            </Button>
            <label htmlFor={`texto-${leadId}`} className="sr-only">
              Mensagem
            </label>
            <textarea
              ref={caixa}
              id={`texto-${leadId}`}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  enviar();
                }
              }}
              rows={1}
              maxLength={4000}
              placeholder={podeMandar ? "Digite sua mensagem…" : "O WhatsApp não está pronto para mandar"}
              disabled={!podeMandar || pendente}
              className="foco-campo max-h-40 min-h-11 flex-1 resize-none rounded-[var(--raio-controle)] border border-input bg-superficie px-4 py-2.5 text-base text-foreground placeholder:text-texto-secundario hover:border-texto-secundario focus-visible:border-primario-texto disabled:cursor-not-allowed disabled:opacity-50"
            />
            {texto.trim() ? (
              <Button type="submit" size="icon" className="size-11 shrink-0" aria-label="Mandar" disabled={!podeMandar || pendente}>
                {pendente ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
              </Button>
            ) : (
              <GravadorDeAudio desabilitado={!podeMandar} aoGravar={(audio, mime) => subir(audio, mime, `audio.${mime.split("/")[1] ?? "webm"}`, true)} />
            )}
          </form>
        </div>
      ) : null}
    </section>
  );
}
