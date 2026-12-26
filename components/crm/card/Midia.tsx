"use client";

import { useEffect, useState } from "react";
import { FileText } from "lucide-react";
import { urlDaMidiaNoWhatsapp } from "@/modulos/crm/conversa";
import type { MensagemDoCard } from "./tipos";

// A mídia de uma mensagem (áudio para ouvir, imagem, vídeo, documento), pela URL assinada de 1 h.
export function Midia({ m }: { m: MensagemDoCard }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (m.midia_status !== "pronta") return;
    let vivo = true;
    void urlDaMidiaNoWhatsapp(m.id).then((u) => vivo && setUrl(u));
    return () => {
      vivo = false;
    };
  }, [m.id, m.midia_status]);
  if (m.midia_status === "pendente") return <p className="text-xs text-texto-secundario">Baixando o arquivo…</p>;
  if (m.midia_status === "falhou") return <p className="text-xs text-erro-texto">Não deu para baixar o arquivo.</p>;
  if (!url) return null;
  if (m.tipo === "audio") return <audio controls preload="none" src={url} className="h-10 w-full max-w-[260px]" aria-label="Áudio da conversa" />;
  if (m.tipo === "imagem" || m.tipo === "figurinha")
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className="block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={m.texto ?? "Imagem enviada na conversa"} className="max-h-64 rounded-dentro object-contain" loading="lazy" />
      </a>
    );
  if (m.tipo === "video") return <video controls preload="none" src={url} className="max-h-64 w-full rounded-dentro" />;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 underline underline-offset-4">
      <FileText className="size-4" aria-hidden /> {m.midia_nome ?? "Documento"}
    </a>
  );
}
