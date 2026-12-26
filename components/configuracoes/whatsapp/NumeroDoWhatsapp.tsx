"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, QrCode, RefreshCw, ShieldCheck, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatarTelefone } from "@/lib/whatsapp/telefone";
import { conectarWhatsapp, conferirWebhookDoWhatsapp, desconectarWhatsapp, situacaoDoWhatsapp } from "@/modulos/crm/conversa";

// O número do sistema, no jeito do Venttur em produção: o estado, o QR code para conectar (conferido a
// cada 5 s enquanto a aba está à vista, sem prazo; o QR se renova sozinho e o acompanhamento volta
// depois de recarregar a página), "Verificar status" quando desconectado e, conectado, o número,
// "Conferir o webhook" (religa as mensagens para este sistema sem tocar em outros) e desconectar.

const INTERVALO_MS = 5000;
const ACOES_DO_WEBHOOK: Record<string, string> = {
  manter: "O webhook está certo: as mensagens chegam neste sistema.",
  update: "Atualizei o webhook: as mensagens voltam a chegar neste sistema.",
  add: "Liguei o webhook: as mensagens passam a chegar neste sistema.",
  simples: "Liguei o webhook: as mensagens passam a chegar neste sistema.",
};

export function NumeroDoWhatsapp({ estado: inicial, numero: numeroInicial, podeConfigurar }: { estado: string; numero: string | null; podeConfigurar: boolean }) {
  const router = useRouter();
  const [estado, setEstado] = useState(inicial);
  const [numero, setNumero] = useState(numeroInicial);
  const [qr, setQr] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const parar = useRef<ReturnType<typeof setInterval> | null>(null);

  function pararDeAcompanhar() {
    if (parar.current) clearInterval(parar.current);
    parar.current = null;
  }

  function acompanhar() {
    pararDeAcompanhar();
    parar.current = setInterval(async () => {
      if (typeof document !== "undefined" && document.hidden) return; // aba escondida: espera
      const r = await situacaoDoWhatsapp();
      if (!r.ok) return;
      setEstado(r.situacao.estado);
      if (r.situacao.qrcode) setQr(r.situacao.qrcode);
      if (r.situacao.estado === "conectado") {
        pararDeAcompanhar();
        setQr(null);
        setNumero(r.situacao.numero);
        toast.success("WhatsApp conectado.");
        router.refresh();
      }
    }, INTERVALO_MS);
  }

  // conectando quando a página abriu (recarregou no meio da leitura): volta a acompanhar e a mostrar o QR
  useEffect(() => {
    if (inicial === "conectando" && podeConfigurar) acompanhar();
    return pararDeAcompanhar;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function conectar() {
    iniciar(async () => {
      const r = await conectarWhatsapp();
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      setEstado(r.situacao.estado);
      setQr(r.situacao.qrcode);
      if (r.situacao.estado === "conectado") {
        setNumero(r.situacao.numero);
        router.refresh();
      } else acompanhar();
    });
  }

  function verificar() {
    iniciar(async () => {
      const r = await situacaoDoWhatsapp();
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      setEstado(r.situacao.estado);
      if (r.situacao.estado === "conectado") {
        setNumero(r.situacao.numero);
        toast.success("O número está conectado.");
        router.refresh();
      } else toast.message(r.situacao.estado === "conectando" ? "Esperando a leitura do QR code." : "O número continua desconectado.");
    });
  }

  function conferirWebhook() {
    iniciar(async () => {
      const r = await conferirWebhookDoWhatsapp();
      if (!r.ok) toast.error(r.erro);
      else toast.success(ACOES_DO_WEBHOOK[r.acao] ?? "Webhook conferido.");
    });
  }

  function desconectar() {
    if (!window.confirm("Desconectar o WhatsApp? As mensagens, os lembretes e a IA param até conectar de novo.")) return;
    iniciar(async () => {
      const r = await desconectarWhatsapp();
      if (!r.ok) toast.error(r.erro);
      else {
        pararDeAcompanhar();
        setEstado("desconectado");
        setQr(null);
        setNumero(null);
        router.refresh();
      }
    });
  }

  const conectado = estado === "conectado";
  return (
    <div className="flex flex-col gap-4" data-testid="numero-do-whatsapp" data-estado={estado}>
      <p className="flex items-center gap-2 text-sm text-texto">
        {conectado ? <CheckCircle2 className="size-5 text-sucesso" aria-hidden /> : <Smartphone className="size-5 text-texto-secundario" aria-hidden />}
        {conectado ? `Conectado${numero ? ` · ${formatarTelefone(numero)}` : ""}` : estado === "conectando" ? "Esperando a leitura do QR code" : "Desconectado"}
      </p>
      {qr ? (
        <figure className="flex flex-col items-start gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="QR code para conectar o WhatsApp" className="size-64 rounded-dentro border border-borda bg-white p-2" data-testid="qr-code" />
          <figcaption className="max-w-sm text-sm text-texto-secundario">
            No celular do número da empresa: WhatsApp › Configurações › Aparelhos conectados › Conectar um aparelho, e aponte a câmera para o código. O código se renova sozinho.
          </figcaption>
        </figure>
      ) : null}
      {podeConfigurar ? (
        <div className="flex flex-wrap gap-2">
          {!conectado ? (
            <>
              <Button type="button" className="h-11 px-4" onClick={conectar} disabled={pendente}>
                {pendente ? <Loader2 className="animate-spin" aria-hidden /> : <QrCode aria-hidden />}
                {qr ? "Gerar outro QR code" : "Conectar pelo QR code"}
              </Button>
              <Button type="button" variant="outline" className="h-11 px-4" onClick={verificar} disabled={pendente}>
                <RefreshCw aria-hidden />
                Verificar status
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" className="h-11 px-4" onClick={conferirWebhook} disabled={pendente}>
                <ShieldCheck aria-hidden />
                Conferir o webhook
              </Button>
              <Button type="button" variant="outline" className="h-11 px-4" onClick={desconectar} disabled={pendente}>
                Desconectar
              </Button>
            </>
          )}
        </div>
      ) : (
        <p className="text-sm text-texto-secundario">Só quem administra o sistema conecta e desconecta o número.</p>
      )}
    </div>
  );
}
