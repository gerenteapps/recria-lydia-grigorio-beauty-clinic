"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { criarPlano } from "@/modulos/assinaturas/acoes";
import { PERIODICIDADES, type Periodicidade } from "@/modulos/assinaturas/status";

// Novo plano (admin): nome, preço em reais e mensal/anual. Vira um produto com `cycle` na
// AbacatePay (MONTHLY/ANNUALLY). Preço não se edita depois: quem já assina segue no antigo.
const ROTULO: Record<Periodicidade, string> = { mensal: "Mensal", anual: "Anual" };

export function FormularioPlano({ aoCriar }: { aoCriar?: () => void }) {
  const router = useRouter();
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [preco, setPreco] = useState("");
  const [periodicidade, setPeriodicidade] = useState<Periodicidade>("mensal");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    iniciar(async () => {
      const r = await criarPlano({ nome, descricao: descricao || undefined, preco, periodicidade });
      if (!r.ok) {
        setErro(r.erro);
        return;
      }
      if (r.aviso) toast.message(r.aviso);
      else toast.success("Plano criado.");
      setNome("");
      setDescricao("");
      setPreco("");
      setPeriodicidade("mensal");
      aoCriar?.();
      router.refresh();
    });
  }

  return (
    <form onSubmit={salvar} className="flex flex-col gap-4" aria-label="Novo plano">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="plano-nome">Nome do plano</Label>
        <Input id="plano-nome" value={nome} onChange={(e) => setNome(e.target.value)} required minLength={2} maxLength={60} placeholder="Plano Mensal" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="plano-preco">Preço (R$)</Label>
          <Input id="plano-preco" value={preco} onChange={(e) => setPreco(e.target.value)} required inputMode="decimal" placeholder="97,00" autoComplete="off" />
        </div>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">Cobrança</legend>
          <div className="grid grid-cols-2 gap-2" role="radiogroup">
            {PERIODICIDADES.map((p) => (
              <label
                key={p}
                className={cn(
                  "flex h-11 cursor-pointer items-center justify-center rounded-controle border text-sm font-medium transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                  periodicidade === p ? "border-primary bg-primary/15 text-primario-texto" : "hover:bg-muted",
                )}
              >
                <input type="radio" name="plano-periodicidade" value={p} checked={periodicidade === p} onChange={() => setPeriodicidade(p)} className="sr-only" />
                {ROTULO[p]}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="plano-descricao">Descrição (opcional)</Label>
        <Input id="plano-descricao" value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={200} placeholder="O que o cliente recebe" />
      </div>
      {erro && (
        <p role="alert" className="text-sm text-erro">
          {erro}
        </p>
      )}
      <Button type="submit" className="h-11 sm:self-start" disabled={pendente}>
        {pendente ? <Loader2 aria-hidden className="animate-spin" /> : <Plus aria-hidden />} Criar plano
      </Button>
    </form>
  );
}
