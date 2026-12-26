"use client";

import { useActionState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BotaoEnviar } from "@/components/layout/BotaoEnviar";
import { aceitarConvite, type EstadoDoConvite } from "./acoes";

export function FormularioConvite({ token, email }: { token: string; email: string }) {
  const [estado, agir] = useActionState<EstadoDoConvite, FormData>(aceitarConvite, null);
  return (
    <form action={agir} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      {estado?.erro && (
        <p role="alert" className="rounded-dentro border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-erro-texto">
          {estado.erro}
        </p>
      )}
      <div className="space-y-2">
        <Label htmlFor="email">E-mail do convite</Label>
        <Input id="email" value={email} readOnly disabled className="h-11" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="nome">Seu nome</Label>
        <Input id="nome" name="nome" autoComplete="name" required minLength={2} maxLength={80} autoFocus className="h-11" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="senha">Crie uma senha</Label>
        <Input id="senha" name="senha" type="password" autoComplete="new-password" required minLength={8} className="h-11" />
        <p className="text-xs text-muted-foreground">Pelo menos 8 caracteres. Depois você também pode entrar por link no e-mail.</p>
      </div>
      <BotaoEnviar className="h-11 w-full">Entrar na equipe</BotaoEnviar>
    </form>
  );
}
