"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// O link do checkout da AbacatePay para mandar ao cliente: copiar (com aviso), abrir e, no
// celular, compartilhar. QR do PIX só quando a AbacatePay devolve o brCodeBase64; senão, só o
// link (a página da AbacatePay mostra o QR e o cartão).

async function copiar(texto: string, aviso: string) {
  try {
    await navigator.clipboard.writeText(texto);
    toast.success(aviso);
    return true;
  } catch {
    toast.error("Não deu para copiar. Selecione o texto e copie à mão.");
    return false;
  }
}

export function LinkDeCobranca({
  url,
  brCode,
  brCodeBase64,
  ensaio,
  compacto,
  className,
}: {
  url: string;
  brCode?: string | null;
  brCodeBase64?: string | null;
  ensaio?: boolean;
  compacto?: boolean;
  className?: string;
}) {
  const [copiado, setCopiado] = useState(false);
  const podeCompartilhar = typeof navigator !== "undefined" && typeof navigator.share === "function";

  async function aoCopiar() {
    if (await copiar(url, "Link copiado.")) {
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    }
  }

  if (compacto) {
    return (
      <div className={cn("flex items-center gap-1", className)}>
        <Button type="button" variant="outline" size="lg" className="h-10" onClick={aoCopiar} aria-label="Copiar link de pagamento">
          {copiado ? <Check aria-hidden /> : <Copy aria-hidden />} Copiar link
        </Button>
        <Button variant="ghost" size="icon-lg" className="size-10" render={<a href={url} target="_blank" rel="noopener noreferrer" aria-label="Abrir o checkout" />}>
          <ExternalLink aria-hidden />
        </Button>
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Link de pagamento</span>
        <input
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          data-testid="link-de-pagamento"
          className="h-11 w-full min-w-0 truncate rounded-controle border border-input bg-superficie/50 px-3.5 font-mono text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30"
        />
      </label>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <Button type="button" className="h-11" onClick={aoCopiar}>
          {copiado ? <Check aria-hidden /> : <Copy aria-hidden />} {copiado ? "Copiado" : "Copiar link"}
        </Button>
        <Button variant="outline" className="h-11" render={<a href={url} target="_blank" rel="noopener noreferrer" />}>
          <ExternalLink aria-hidden /> {ensaio ? "Abrir checkout de ensaio" : "Abrir checkout"}
        </Button>
        {podeCompartilhar && (
          <Button
            type="button"
            variant="outline"
            className="col-span-2 h-11 sm:col-span-1"
            onClick={() => navigator.share({ title: "Link de pagamento", url }).catch(() => {})}
          >
            <Share2 aria-hidden /> Compartilhar
          </Button>
        )}
      </div>
      {brCodeBase64 && (
        <figure className="flex flex-col items-center gap-2 rounded-dentro border p-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- data URL do QR devolvido pela AbacatePay */}
          <img src={brCodeBase64} alt="QR code do PIX" width={192} height={192} className="size-48 rounded-[max(2px,calc(var(--raio-dentro)-17px))] bg-white p-2" />
          <figcaption className="text-xs text-muted-foreground">Aponte a câmera do app do banco</figcaption>
        </figure>
      )}
      {brCode && (
        <Button type="button" variant="secondary" className="h-11" onClick={() => copiar(brCode, "PIX copia e cola copiado.")}>
          <Copy aria-hidden /> Copiar PIX copia e cola
        </Button>
      )}
      {ensaio && (
        <p className="text-sm text-muted-foreground">Modo de ensaio: abra o checkout e toque em Simular pagamento para ver a assinatura ficar Ativa.</p>
      )}
    </div>
  );
}
