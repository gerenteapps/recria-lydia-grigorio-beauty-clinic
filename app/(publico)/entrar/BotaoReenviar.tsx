"use client";

import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";

// "Reenviar" travado até passar 1 minuto do último envio (o intervalo do Supabase), com a
// contagem no próprio botão. Quem usa passa uma `key` nova a cada envio.
export function BotaoReenviar({ segundos }: { segundos: number }) {
  const [restam, setRestam] = useState(segundos);
  const { pending } = useFormStatus();

  useEffect(() => {
    if (restam <= 0) return;
    const t = setTimeout(() => setRestam((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [restam]);

  return (
    <button type="submit" disabled={restam > 0 || pending} aria-busy={pending} className="min-h-11 underline underline-offset-4 disabled:cursor-not-allowed disabled:no-underline disabled:opacity-70">
      {restam > 0 ? `Reenviar em ${restam} s` : pending ? "Reenviando…" : "Reenviar"}
    </button>
  );
}
