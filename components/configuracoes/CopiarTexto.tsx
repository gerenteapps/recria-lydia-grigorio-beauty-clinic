"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

// Campo só leitura com botão "Copiar" (link do convite, endereço do webhook).
export function CopiarTexto({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="flex items-stretch gap-2">
      <input readOnly value={texto} aria-label={rotulo} onFocus={(e) => e.currentTarget.select()} className="h-11 min-w-0 flex-1 rounded-controle border border-input bg-muted/40 px-3 font-mono text-xs" />
      <Button
        type="button"
        variant="outline"
        className="h-11 px-3"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(texto);
            setCopiado(true);
            toast.success("Copiado.");
            setTimeout(() => setCopiado(false), 2000);
          } catch {
            toast.error("Não deu para copiar. Selecione o texto e copie à mão.");
          }
        }}
      >
        {copiado ? <Check aria-hidden /> : <Copy aria-hidden />}
        {copiado ? "Copiado" : "Copiar"}
      </Button>
    </div>
  );
}
