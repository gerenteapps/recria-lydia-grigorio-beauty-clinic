"use client";

import { useActionState, useTransition } from "react";
import { toast } from "sonner";
import { BotaoEnviar } from "@/components/layout/BotaoEnviar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cancelarConvite, convidar, type ResultadoDoConvite } from "@/app/(app)/admin/acoes";
import { CLASSE_CAMPO } from "@/components/crm/campos";
import { dataCurta } from "@/lib/utils/formatos";
import { CopiarTexto } from "@/components/configuracoes/CopiarTexto";

type Convite = { id: string; email: string; papel: "admin" | "membro"; expira_em: string; criado_em: string };

// Convidar por link (Administração › Usuários): o link aparece para copiar; com a Resend ligada,
// também vai por e-mail. Embaixo, os convites em aberto, com "Cancelar".
export function ConvidarPessoa({ convites }: { convites: Convite[] }) {
  const [estado, agir] = useActionState<ResultadoDoConvite, FormData>(convidar, null);
  const [cancelando, iniciar] = useTransition();
  return (
    <div className="space-y-5">
      <form action={agir} className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
        <div className="space-y-1.5">
          <Label htmlFor="convite-email">E-mail</Label>
          <Input id="convite-email" name="email" type="email" inputMode="email" required placeholder="pessoa@exemplo.com" className="h-11" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="convite-papel">Papel</Label>
          <select id="convite-papel" name="papel" defaultValue="membro" className={CLASSE_CAMPO}>
            <option value="membro">Membro</option>
            <option value="admin">Admin</option>
          </select>
        </div>
        <BotaoEnviar className="h-11 px-4">Gerar convite</BotaoEnviar>
      </form>

      {estado && !estado.ok && (
        <p role="alert" className="rounded-dentro border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-erro-texto">
          {estado.erro}
        </p>
      )}
      {estado?.ok && (
        <div role="status" className="space-y-2 rounded-dentro border border-sucesso/40 bg-sucesso/10 p-3">
          <p className="text-sm">
            Convite para <strong>{estado.email}</strong> criado{estado.enviado ? " e enviado por e-mail" : ""}. {estado.enviado ? "Se não chegar, mande este link:" : "Mande este link para a pessoa:"}
          </p>
          <CopiarTexto texto={estado.link} rotulo="Link do convite" />
          <p className="text-xs text-muted-foreground">O link só aparece agora. Se perder, gere outro (o anterior deixa de valer).</p>
        </div>
      )}

      {convites.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold">Convites em aberto</h3>
          <ul className="divide-y rounded-dentro border">
            {convites.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{c.email}</span>
                  <span className="block text-xs text-muted-foreground">
                    {c.papel === "admin" ? "Admin" : "Membro"} · vale até {dataCurta(c.expira_em)}
                  </span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 px-3"
                  disabled={cancelando}
                  onClick={() =>
                    iniciar(async () => {
                      const r = await cancelarConvite(c.id);
                      if (r.ok) toast.success(r.mensagem ?? "Convite cancelado.");
                      else toast.error(r.erro);
                    })
                  }
                >
                  Cancelar
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
