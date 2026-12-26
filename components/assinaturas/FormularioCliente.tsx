"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { criarCliente } from "@/modulos/assinaturas/acoes";

// Cadastro de quem paga. E-mail é obrigatório (a AbacatePay exige); se já existir um cliente
// com o mesmo e-mail, ele é atualizado em vez de duplicado. CPF/CNPJ ajuda o PIX a casar.

export interface CamposDoCliente {
  nome: string;
  email: string;
  telefone: string;
  documento: string;
}

export const CLIENTE_VAZIO: CamposDoCliente = { nome: "", email: "", telefone: "", documento: "" };

/** Só os campos (reaproveitados na Nova assinatura). */
export function CamposDoClienteNovo({ valor, aoMudar, prefixo = "cliente" }: { valor: CamposDoCliente; aoMudar: (v: CamposDoCliente) => void; prefixo?: string }) {
  const campo = (nome: keyof CamposDoCliente) => ({
    value: valor[nome],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => aoMudar({ ...valor, [nome]: e.target.value }),
  });
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${prefixo}-nome`}>Nome</Label>
        <Input id={`${prefixo}-nome`} {...campo("nome")} required minLength={2} maxLength={120} autoComplete="name" placeholder="Nome completo" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${prefixo}-email`}>E-mail</Label>
        <Input id={`${prefixo}-email`} type="email" {...campo("email")} required maxLength={254} autoComplete="email" inputMode="email" placeholder="nome@exemplo.com.br" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${prefixo}-telefone`}>Celular (opcional)</Label>
          <Input id={`${prefixo}-telefone`} type="tel" {...campo("telefone")} maxLength={30} autoComplete="tel" inputMode="tel" placeholder="(11) 98888-0000" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${prefixo}-documento`}>CPF ou CNPJ (opcional)</Label>
          <Input id={`${prefixo}-documento`} {...campo("documento")} maxLength={30} inputMode="numeric" autoComplete="off" placeholder="Só números" />
        </div>
      </div>
    </>
  );
}

export function FormularioCliente({ aoCriar }: { aoCriar?: (id: string) => void }) {
  const router = useRouter();
  const [valor, setValor] = useState<CamposDoCliente>(CLIENTE_VAZIO);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    iniciar(async () => {
      const r = await criarCliente({
        nome: valor.nome,
        email: valor.email,
        telefone: valor.telefone || undefined,
        documento: valor.documento || undefined,
      });
      if (!r.ok) {
        setErro(r.erro);
        return;
      }
      if (r.aviso) toast.message(r.aviso);
      else toast.success("Cliente salvo.");
      setValor(CLIENTE_VAZIO);
      aoCriar?.(r.dados.id);
      router.refresh();
    });
  }

  return (
    <form onSubmit={salvar} className="flex flex-col gap-4" aria-label="Novo cliente">
      <CamposDoClienteNovo valor={valor} aoMudar={setValor} />
      {erro && (
        <p role="alert" className="text-sm text-erro">
          {erro}
        </p>
      )}
      <Button type="submit" className="h-11 sm:self-start" disabled={pendente}>
        {pendente ? <Loader2 aria-hidden className="animate-spin" /> : <UserPlus aria-hidden />} Salvar cliente
      </Button>
    </form>
  );
}
