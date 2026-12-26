"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

type Resultado = { ok: true; mensagem?: string } | { ok: false; erro: string };

// Formulário que chama uma Server Action e mostra o resultado num toast (Salvar, Renomear…).
// `irParaAoSalvar` leva a outro caminho depois do sucesso (a troca obrigatória da senha vai ao Início).
export function FormularioSimples({
  acao,
  rotulo = "Salvar",
  children,
  className,
  limparAoSalvar = false,
  irParaAoSalvar,
}: {
  acao: (dados: FormData) => Promise<Resultado>;
  rotulo?: string;
  children: React.ReactNode;
  className?: string;
  limparAoSalvar?: boolean;
  irParaAoSalvar?: string;
}) {
  const [pendente, iniciar] = useTransition();
  const router = useRouter();
  return (
    <form
      className={className}
      action={(dados) =>
        iniciar(async () => {
          const r = await acao(dados);
          if (r.ok) {
            toast.success(r.mensagem ?? "Salvo.");
            if (irParaAoSalvar) router.push(irParaAoSalvar);
          } else toast.error(r.erro);
        })
      }
      onSubmit={(e) => {
        if (limparAoSalvar) {
          const formulario = e.currentTarget;
          setTimeout(() => formulario.reset(), 0);
        }
      }}
    >
      <fieldset disabled={pendente} className="space-y-3">
        {children}
        <Button type="submit" className="h-11 px-4">
          {pendente && <Loader2 className="animate-spin" aria-hidden />}
          {rotulo}
        </Button>
      </fieldset>
    </form>
  );
}
