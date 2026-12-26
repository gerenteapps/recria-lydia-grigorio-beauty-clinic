"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

// O microfone da caixa de mensagem (como o Venttur): grava com o MediaRecorder (ogg/opus quando o
// navegador grava assim, webm/opus no Chrome, mp4 no Safari) e entrega o áudio para ir como mensagem
// de voz. Enquanto grava, mostra o tempo, "Cancelar" e "Enviar".

const FORMATOS = ["audio/ogg;codecs=opus", "audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
const LIMITE_SEGUNDOS = 5 * 60;

export function GravadorDeAudio({ desabilitado, aoGravar }: { desabilitado?: boolean; aoGravar: (audio: Blob, mime: string) => Promise<void> }) {
  const [gravando, setGravando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const gravador = useRef<MediaRecorder | null>(null);
  const pedacos = useRef<Blob[]>([]);
  const relogio = useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelado = useRef(false);

  useEffect(
    () => () => {
      if (relogio.current) clearInterval(relogio.current);
      gravador.current?.stream.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  async function comecar() {
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      toast.error("Este navegador não grava áudio.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = FORMATOS.find((f) => MediaRecorder.isTypeSupported(f)) ?? "";
      const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      pedacos.current = [];
      cancelado.current = false;
      r.ondataavailable = (e) => e.data.size > 0 && pedacos.current.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (relogio.current) clearInterval(relogio.current);
        setGravando(false);
        if (cancelado.current || pedacos.current.length === 0) return;
        const tipo = (r.mimeType || mime || "audio/webm").split(";")[0]!;
        setEnviando(true);
        try {
          await aoGravar(new Blob(pedacos.current, { type: tipo }), tipo);
        } finally {
          setEnviando(false);
        }
      };
      gravador.current = r;
      r.start();
      setSegundos(0);
      setGravando(true);
      relogio.current = setInterval(() => {
        setSegundos((s) => {
          if (s + 1 >= LIMITE_SEGUNDOS) r.stop();
          return s + 1;
        });
      }, 1000);
    } catch {
      toast.error("Sem acesso ao microfone. Libere o microfone para este site no navegador.");
    }
  }

  function parar(cancelar: boolean) {
    cancelado.current = cancelar;
    if (gravador.current?.state === "recording") gravador.current.stop();
  }

  if (enviando)
    return (
      <Button type="button" size="icon" className="size-11 shrink-0" disabled aria-label="Enviando o áudio">
        <Loader2 className="animate-spin" aria-hidden />
      </Button>
    );
  if (gravando)
    return (
      <div className="flex shrink-0 items-center gap-1.5" data-testid="gravando-audio">
        <span className="inline-flex items-center gap-1.5 px-1 text-sm text-erro-texto tabular-nums" aria-live="polite">
          <span className="size-2 animate-pulse rounded-full bg-erro" aria-hidden />
          {String(Math.floor(segundos / 60)).padStart(1, "0")}:{String(segundos % 60).padStart(2, "0")}
        </span>
        <Button type="button" variant="ghost" size="icon" className="size-11" aria-label="Cancelar o áudio" onClick={() => parar(true)}>
          <Trash2 aria-hidden />
        </Button>
        <Button type="button" size="icon" className="size-11" aria-label="Enviar o áudio" onClick={() => parar(false)}>
          <Send aria-hidden />
        </Button>
      </div>
    );
  return (
    <Button type="button" variant="outline" size="icon" className="size-11 shrink-0" aria-label="Gravar um áudio" disabled={desabilitado} onClick={() => void comecar()}>
      <Mic aria-hidden />
    </Button>
  );
}
