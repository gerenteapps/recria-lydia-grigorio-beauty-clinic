"use client";

import { useActionState, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { BotaoEnviar } from "@/components/layout/BotaoEnviar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { criarLead, type Resultado } from "@/modulos/crm/acoes";
import type { Etapa } from "@/modulos/crm/dal";
import { CLASSE_AREA, CLASSE_CAMPO, comParametros, type PessoaDaEquipe } from "./campos";

// "Novo lead": botão + Sheet com o formulário (Server Action criarLead com useActionState).
// Nasce na 1ª etapa do funil (ou na escolhida) e com você como responsável. `abertoInicial` abre a
// folha ao chegar (o "+ Novo lead" do Início leva a /crm?novo=1); fechar tira o ?novo da URL.
export function NovoLead({ etapas, equipe, usuarioId, origens, etapaInicialId, abertoInicial = false }: { etapas: Etapa[]; equipe: PessoaDaEquipe[]; usuarioId: string; origens: string[]; etapaInicialId?: string; abertoInicial?: boolean }) {
  const [aberto, setAberto] = useState(abertoInicial && etapas.length > 0);
  const router = useRouter();
  const caminho = usePathname();
  const parametros = useSearchParams();
  function mudar(valor: boolean) {
    setAberto(valor);
    if (!valor && parametros.has("novo")) router.replace(comParametros(caminho, parametros, { novo: null }), { scroll: false });
  }
  return (
    <>
      <Button type="button" size="sm" className="h-10 px-4 max-sm:h-11" onClick={() => setAberto(true)} disabled={etapas.length === 0}>
        <Plus aria-hidden /> Novo lead
      </Button>
      <Sheet open={aberto} onOpenChange={mudar}>
        <SheetContent side="right" className="w-full overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="text-h3">Novo lead</SheetTitle>
            <SheetDescription>Só o nome é obrigatório. O resto dá para completar depois.</SheetDescription>
          </SheetHeader>
          {aberto && <Formulario etapas={etapas} equipe={equipe} usuarioId={usuarioId} origens={origens} etapaInicialId={etapaInicialId} aoCriar={() => mudar(false)} />}
        </SheetContent>
      </Sheet>
    </>
  );
}

function Formulario({ etapas, equipe, usuarioId, origens, etapaInicialId, aoCriar }: { etapas: Etapa[]; equipe: PessoaDaEquipe[]; usuarioId: string; origens: string[]; etapaInicialId?: string; aoCriar: () => void }) {
  const [estado, agir] = useActionState<Resultado | null, FormData>(criarLead, null);
  useEffect(() => {
    if (estado?.ok) {
      toast.success(estado.mensagem ?? "Lead criado.");
      aoCriar();
    }
  }, [estado, aoCriar]);
  const erro = estado && !estado.ok ? estado.erro : null;
  return (
    <form action={agir} className="space-y-4 px-4 pb-6">
      {erro && (
        <p role="alert" className="rounded-dentro border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-erro-texto">
          {erro}
        </p>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="novo-nome">Nome</Label>
        <Input id="novo-nome" name="nome" required maxLength={120} autoFocus autoComplete="off" className="h-11" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="novo-telefone">Telefone</Label>
          <Input id="novo-telefone" name="telefone" type="tel" inputMode="tel" placeholder="(11) 98888-0000" className="h-11" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="novo-email">E-mail</Label>
          <Input id="novo-email" name="email" type="email" inputMode="email" className="h-11" />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="novo-etapa">Etapa</Label>
          <select id="novo-etapa" name="etapa_id" defaultValue={etapaInicialId ?? etapas[0]?.id} className={CLASSE_CAMPO}>
            {etapas.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nome}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="novo-responsavel">Responsável</Label>
          <select id="novo-responsavel" name="responsavel_id" defaultValue={usuarioId} className={CLASSE_CAMPO}>
            <option value="">Ninguém</option>
            {equipe
              .filter((p) => p.ativo)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                  {p.id === usuarioId ? " (você)" : ""}
                </option>
              ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="novo-valor">Valor estimado (R$)</Label>
          <Input id="novo-valor" name="valor" inputMode="decimal" placeholder="0,00" className="h-11" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="novo-origem">Origem</Label>
          <Input id="novo-origem" name="origem" maxLength={60} list="origens-usadas" placeholder="Instagram, indicação…" className="h-11" />
          <datalist id="origens-usadas">
            {origens.map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="novo-etiquetas">Etiquetas</Label>
        <Input id="novo-etiquetas" name="etiquetas" placeholder="vip, plano-anual" className="h-11" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="novo-observacoes">Observações</Label>
        <textarea id="novo-observacoes" name="observacoes" maxLength={4000} className={CLASSE_AREA} />
      </div>
      <BotaoEnviar className="h-11 w-full">Criar lead</BotaoEnviar>
    </form>
  );
}
