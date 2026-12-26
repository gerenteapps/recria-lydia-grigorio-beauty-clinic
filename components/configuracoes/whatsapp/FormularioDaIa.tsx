"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { salvarIaDoWhatsapp } from "@/modulos/crm/conversa";

// A IA que responde no WhatsApp: ligar, o nome, o modelo, o que ela sabe da empresa (serviços,
// preços, endereço, regras), o horário e o teto de gasto por dia (na chave da Anthropic do sistema).

type Valores = { ativa: boolean; nome: string; modelo: "claude-sonnet-5-5" | "claude-haiku-5-5"; dados_da_empresa: string; horario: string; teto_dia_usd: number };

const EXEMPLO = `Serviços: avaliação (gratuita, 30 min), limpeza (R$ 180), clareamento (a partir de R$ 600).
Endereço: Rua das Flores, 120, sala 3, Centro. Estacionamento na rua.
Formas de pagamento: PIX, cartão em até 6x.
Não atendemos convênio.`;

export function FormularioDaIa({ inicial, temChave, podeConfigurar, gastoDeHoje }: { inicial: Valores; temChave: boolean; podeConfigurar: boolean; gastoDeHoje: number | null }) {
  const [v, setV] = useState<Valores>(inicial);
  const [pendente, iniciar] = useTransition();
  const campo = "foco-campo w-full rounded-[var(--raio-controle)] border border-input bg-superficie px-4 py-2.5 text-base text-foreground hover:border-texto-secundario focus-visible:border-primario-texto disabled:opacity-60";
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        iniciar(async () => {
          const r = await salvarIaDoWhatsapp(v);
          if (r.ok) toast.success(v.ativa ? "IA salva e ligada." : "IA salva.");
          else toast.error(r.erro);
        });
      }}
    >
      {!temChave ? (
        <p className="rounded-dentro border border-aviso/40 bg-aviso/10 p-3 text-sm text-aviso-texto">
          Sem a chave da Anthropic (ANTHROPIC_API_KEY), a IA não responde. Quem publicou o sistema cola a chave na Recr.ia, em Conexões, e atualiza o sistema.
        </p>
      ) : null}
      <div className="flex items-center justify-between gap-3 rounded-dentro border border-borda p-3">
        <Label htmlFor="ia-ativa" className="flex flex-col items-start gap-0.5">
          <span className="text-sm font-medium text-texto">Atendimento automático</span>
          <span className="text-xs font-normal text-texto-secundario">A IA responde quem manda mensagem. Quando alguém da equipe responde, ela pausa naquele contato por 12 h.</span>
        </Label>
        <Switch id="ia-ativa" checked={v.ativa} onCheckedChange={(marcado: boolean) => setV((a) => ({ ...a, ativa: marcado }))} disabled={!podeConfigurar || pendente} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ia-nome">Nome da IA</Label>
          <Input id="ia-nome" value={v.nome} maxLength={40} onChange={(e) => setV((a) => ({ ...a, nome: e.target.value }))} disabled={!podeConfigurar || pendente} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ia-modelo">Modelo</Label>
          <select id="ia-modelo" value={v.modelo} onChange={(e) => setV((a) => ({ ...a, modelo: e.target.value as Valores["modelo"] }))} disabled={!podeConfigurar || pendente} className={`${campo} h-12`}>
            <option value="claude-sonnet-5-5">Claude Sonnet 5.5 (melhor conversa)</option>
            <option value="claude-haiku-5-5">Claude Haiku 5.5 (mais barato)</option>
          </select>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ia-dados">O que a IA sabe da empresa</Label>
        <textarea id="ia-dados" value={v.dados_da_empresa} onChange={(e) => setV((a) => ({ ...a, dados_da_empresa: e.target.value }))} rows={7} maxLength={8000} placeholder={EXEMPLO} disabled={!podeConfigurar || pendente} className={campo} aria-describedby="ia-dados-ajuda" />
        <p id="ia-dados-ajuda" className="text-xs text-texto-secundario">
          Serviços, preços, endereço, formas de pagamento e regras. A IA só fala o que estiver aqui; o resto ela passa para a equipe.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ia-horario">Horário de atendimento</Label>
          <Input id="ia-horario" value={v.horario} maxLength={500} placeholder="Seg a sex, 8h às 18h; sáb, 8h às 12h" onChange={(e) => setV((a) => ({ ...a, horario: e.target.value }))} disabled={!podeConfigurar || pendente} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ia-teto">Gasto máximo por dia (US$)</Label>
          <Input id="ia-teto" type="number" inputMode="decimal" min={0.5} max={200} step={0.5} value={v.teto_dia_usd} onChange={(e) => setV((a) => ({ ...a, teto_dia_usd: Number(e.target.value) }))} disabled={!podeConfigurar || pendente} aria-describedby="ia-teto-ajuda" />
          <p id="ia-teto-ajuda" className="text-xs text-texto-secundario">{gastoDeHoje !== null ? `Hoje: US$ ${gastoDeHoje.toFixed(2)}.` : ""} Passou do teto, a IA para até o dia seguinte.</p>
        </div>
      </div>
      {podeConfigurar ? (
        <div>
          <Button type="submit" className="h-11 px-4" disabled={pendente}>
            Salvar a IA
          </Button>
        </div>
      ) : null}
    </form>
  );
}
