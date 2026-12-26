"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FlaskConical, Zap } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { TEXTO_DO_MODO } from "@/lib/automacoes/controle";
import { mudarModo } from "@/modulos/automacoes/acoes";
import type { ControleDaTela } from "@/modulos/automacoes/tipos";
import { cn } from "@/lib/utils";

// Faixa do topo de /automacoes: "Modo simulação" (padrão de empresa nova: o histórico mostra
// o que cada automação faria, nada acontece) ou "Modo real". O admin troca pelo switch; o
// membro só lê. Sem sinal do motor há 3 min, avisa.
export function BannerDeModo({ controle, podeMudar }: { controle: ControleDaTela | null; podeMudar: boolean }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [modo, setModo] = useState<"simulacao" | "real">(controle?.modo ?? "simulacao");
  if (!controle) return null;
  const real = modo === "real";
  const texto = TEXTO_DO_MODO[modo];

  function trocar(ligado: boolean) {
    const novo = ligado ? "real" : "simulacao";
    if (novo === "real" && !window.confirm("Ligar o modo real? As automações ativas passam a criar tarefas, avisar, mover leads e chamar outros sistemas de verdade.")) return;
    iniciar(async () => {
      const r = await mudarModo(novo);
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      setModo(novo);
      toast.success(novo === "real" ? "Modo real ligado." : "Modo simulação ligado.");
      router.refresh();
    });
  }

  return (
    <section
      aria-label={texto.titulo}
      className={cn("respiro-cartao mb-4 flex flex-col gap-3 rounded-cartao border sm:flex-row sm:items-center sm:justify-between", real ? "border-sucesso/30 bg-sucesso/10" : "border-aviso/30 bg-aviso/10")}
    >
      <div className="flex items-start gap-3">
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-tile", real ? "bg-sucesso/15 text-sucesso-texto" : "bg-aviso/15 text-aviso-texto")}>
          {real ? <Zap className="size-4" aria-hidden /> : <FlaskConical className="size-4" aria-hidden />}
        </span>
        <div className="flex flex-col gap-0.5">
          <p className="font-medium">{texto.titulo}</p>
          <p className="text-sm text-muted-foreground">{texto.texto}</p>
          {!controle.vivo && <p className="text-pequeno text-muted-foreground">O executor ainda não deu sinal nos últimos minutos; as automações rodam quando ele passar.</p>}
        </div>
      </div>
      {podeMudar && (
        <label className="flex min-h-11 items-center gap-3 self-start text-sm font-medium sm:self-center">
          <span>Modo real</span>
          <Switch checked={real} disabled={pendente} onCheckedChange={trocar} aria-label="Modo real" />
        </label>
      )}
    </section>
  );
}
