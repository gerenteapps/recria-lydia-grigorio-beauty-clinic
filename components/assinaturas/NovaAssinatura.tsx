"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { CircleCheck, Link2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { criarAssinatura, type LinkGerado } from "@/modulos/assinaturas/acoes";
import { precoDoPlano, type Periodicidade } from "@/modulos/assinaturas/status";
import { CamposDoClienteNovo, CLIENTE_VAZIO, type CamposDoCliente } from "./FormularioCliente";
import { LinkDeCobranca } from "./LinkDeCobranca";

// "Nova assinatura", celular primeiro: quem paga (cadastrado ou novo) → plano → "Gerar link
// de pagamento". O servidor cria o produto e o cliente na AbacatePay se faltarem, chama
// subscriptions/create e devolve o link do checkout (PIX e cartão) para copiar e mandar.

const CAMPO =
  "h-11 w-full rounded-controle border border-input bg-superficie/50 px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 md:text-sm dark:bg-superficie-2/40";

export interface PlanoParaEscolher {
  id: string;
  nome: string;
  descricao: string | null;
  preco_centavos: number;
  periodicidade: Periodicidade;
}

export interface ClienteParaEscolher {
  id: string;
  nome: string;
  email: string | null;
}

export function NovaAssinatura({
  planos,
  clientes,
  clienteInicialId,
  leadInicial,
  bloqueio,
}: {
  planos: PlanoParaEscolher[];
  clientes: ClienteParaEscolher[];
  clienteInicialId?: string | null;
  leadInicial?: { id: string; nome: string; email: string | null; telefone: string | null } | null;
  /** Texto quando não dá para cobrar (sem chave): o formulário fica desabilitado. */
  bloqueio?: string | null;
}) {
  const router = useRouter();
  const [modo, setModo] = useState<"cadastrado" | "novo">(leadInicial || clientes.length === 0 ? "novo" : "cadastrado");
  const [clienteId, setClienteId] = useState(clienteInicialId && clientes.some((c) => c.id === clienteInicialId) ? clienteInicialId : (clientes[0]?.id ?? ""));
  const [novo, setNovo] = useState<CamposDoCliente>(
    leadInicial ? { ...CLIENTE_VAZIO, nome: leadInicial.nome, email: leadInicial.email ?? "", telefone: leadInicial.telefone ?? "" } : CLIENTE_VAZIO,
  );
  const [planoId, setPlanoId] = useState(planos[0]?.id ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [gerado, setGerado] = useState<LinkGerado | null>(null);
  const [pendente, iniciar] = useTransition();

  function gerar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    iniciar(async () => {
      const r =
        modo === "cadastrado"
          ? await criarAssinatura({ plano_id: planoId, cliente_id: clienteId })
          : await criarAssinatura({
              plano_id: planoId,
              novo_cliente: {
                nome: novo.nome,
                email: novo.email,
                telefone: novo.telefone || undefined,
                documento: novo.documento || undefined,
                lead_id: leadInicial?.id ?? null,
              },
            });
      if (!r.ok) {
        setErro(r.erro);
        return;
      }
      if (r.aviso) toast.message(r.aviso);
      else toast.success("Link de pagamento pronto.");
      setGerado(r.dados);
      router.refresh();
    });
  }

  if (gerado) {
    const plano = planos.find((p) => p.id === planoId);
    return (
      <section className="respiro-cartao flex flex-col gap-4 rounded-cartao border bg-card" aria-live="polite" data-testid="link-gerado">
        <div className="flex items-start gap-3">
          <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-sucesso" />
          <div className="min-w-0">
            <p className="font-medium">Link de pagamento pronto</p>
            <p className="text-sm text-muted-foreground">
              Mande para o cliente pelo WhatsApp ou e-mail{plano ? ` (${plano.nome} · ${precoDoPlano(plano)})` : ""}. Quando ele pagar, a assinatura fica Ativa sozinha.
            </p>
          </div>
        </div>
        <LinkDeCobranca url={gerado.url} brCode={gerado.br_code} brCodeBase64={gerado.br_code_base64} ensaio={gerado.ensaio} />
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={() => {
              setGerado(null);
              setNovo(CLIENTE_VAZIO);
            }}
          >
            Fazer outra
          </Button>
          <Button variant="ghost" className="h-11" render={<Link href="/assinaturas" />}>
            Ver assinaturas
          </Button>
        </div>
      </section>
    );
  }

  const desabilitado = Boolean(bloqueio) || pendente;
  return (
    <form onSubmit={gerar} className="flex flex-col gap-6" aria-label="Nova assinatura">
      <fieldset className="flex flex-col gap-3" disabled={desabilitado}>
        <legend className="mb-3 text-h3 font-titulos">1. Quem vai pagar</legend>
        {clientes.length > 0 && (
          <div className="grid grid-cols-2 gap-1 rounded-controle bg-muted p-1" role="tablist" aria-label="Cliente">
            {(["cadastrado", "novo"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={modo === m}
                onClick={() => setModo(m)}
                className={cn(
                  "h-10 rounded-[max(2px,calc(var(--raio-controle)-4px))] text-sm font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                  modo === m ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {m === "cadastrado" ? "Cliente cadastrado" : "Cliente novo"}
              </button>
            ))}
          </div>
        )}
        {modo === "cadastrado" ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="nova-cliente">Cliente</Label>
            <select id="nova-cliente" value={clienteId} onChange={(e) => setClienteId(e.target.value)} className={CAMPO} required>
              {clientes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.email ? `${c.nome} · ${c.email}` : `${c.nome} (sem e-mail)`}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <CamposDoClienteNovo valor={novo} aoMudar={setNovo} prefixo="nova" />
        )}
      </fieldset>

      <fieldset className="flex flex-col gap-2" disabled={desabilitado}>
        <legend className="mb-3 text-h3 font-titulos">2. Plano</legend>
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Plano">
          {planos.map((p) => (
            <label
              key={p.id}
              className={cn(
                "flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-dentro border px-4 py-3 transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                planoId === p.id ? "border-primary bg-primary/10" : "hover:bg-muted/60",
              )}
            >
              <span className="min-w-0">
                <span className="block font-medium">{p.nome}</span>
                {p.descricao && <span className="block truncate text-sm text-muted-foreground">{p.descricao}</span>}
              </span>
              <span className="flex shrink-0 items-center gap-3">
                <span className="text-sm font-medium tabular-nums">{precoDoPlano(p)}</span>
                <input type="radio" name="nova-plano" value={p.id} checked={planoId === p.id} onChange={() => setPlanoId(p.id)} className="size-5 accent-primary" />
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {(erro || bloqueio) && (
        <p role="alert" className="rounded-cartao bg-erro/10 px-3 py-2 text-sm text-erro-texto">
          {erro ?? bloqueio}
        </p>
      )}

      <div className="sticky bottom-20 z-10 -mx-4 border-t bg-background/95 px-4 py-3 backdrop-blur md:static md:mx-0 md:border-0 md:bg-transparent md:p-0">
        <Button type="submit" className="h-12 w-full md:h-11 md:w-auto" disabled={desabilitado || !planoId || (modo === "cadastrado" && !clienteId)}>
          {pendente ? <Loader2 aria-hidden className="animate-spin" /> : <Link2 aria-hidden />} Gerar link de pagamento
        </Button>
        <p className="mt-2 text-xs text-muted-foreground">O cliente paga por PIX ou cartão na página da AbacatePay; a cobrança se repete sozinha a cada ciclo.</p>
      </div>
    </form>
  );
}
