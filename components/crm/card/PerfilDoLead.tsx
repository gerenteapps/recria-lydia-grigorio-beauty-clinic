"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dataCurta, iniciais, moeda, telefoneBonito } from "@/lib/utils/formatos";
import { apagarLead, arquivarLead, editarLead, reativarLead } from "@/modulos/crm/acoes";
import { atualizarFotoDoLead } from "@/modulos/crm/conversa";
import type { Lead } from "@/modulos/crm/dal";
import { CLASSE_AREA } from "../campos";
import { ConfirmarAcao } from "../ConfirmarAcao";

// A aba Perfil do painel do card (como o "Dados" do Venttur): a foto do WhatsApp, o resumo do contato,
// "Atualizar foto do WhatsApp", o formulário de editar e arquivar/apagar.
export function PerfilDoLead({ lead, podeEscrever, podeApagar }: { lead: Lead; podeEscrever: boolean; podeApagar: boolean }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const fazer = (acao: () => Promise<{ ok: boolean; erro?: string; mensagem?: string }>, sucesso: string) =>
    iniciar(async () => {
      const r = await acao();
      if (r.ok) {
        toast.success(r.mensagem ?? sucesso);
        router.refresh();
      } else toast.error(r.erro ?? "Não deu certo.");
    });
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <Avatar className="size-16">
          {lead.foto_url ? <AvatarImage src={lead.foto_url} alt={`Foto de ${lead.nome}`} /> : null}
          <AvatarFallback className="bg-destaque-suave text-lg font-medium text-primario-texto">{iniciais(lead.nome)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="truncate font-medium text-texto">{lead.nome}</p>
          {lead.telefone ? <p className="text-sm text-texto-secundario">{telefoneBonito(lead.telefone)}</p> : null}
          {lead.email ? <p className="truncate text-sm text-texto-secundario">{lead.email}</p> : null}
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
        <dt className="text-texto-secundario">Criado em</dt>
        <dd>{dataCurta(lead.criado_em)}</dd>
        <dt className="text-texto-secundario">Origem</dt>
        <dd>{lead.origem || "—"}</dd>
        <dt className="text-texto-secundario">Valor</dt>
        <dd className="tabular-nums">{lead.valor_estimado_centavos > 0 ? moeda(lead.valor_estimado_centavos) : "—"}</dd>
        {lead.etiquetas.length ? (
          <>
            <dt className="text-texto-secundario">Etiquetas</dt>
            <dd>{lead.etiquetas.join(", ")}</dd>
          </>
        ) : null}
      </dl>
      {lead.telefone ? (
        <Button type="button" variant="outline" className="h-11 w-full" disabled={pendente} onClick={() => fazer(() => atualizarFotoDoLead(lead.id).then((r) => (r.ok ? { ok: true } : r)), "Foto e nome conferidos no WhatsApp.")}>
          {pendente ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />} Atualizar foto do WhatsApp
        </Button>
      ) : null}

      <form
        action={(dados) =>
          iniciar(async () => {
            const r = await editarLead(lead.id, dados);
            if (r.ok) {
              toast.success(r.mensagem ?? "Lead salvo.");
              router.refresh();
            } else toast.error(r.erro);
          })
        }
        className="flex flex-col gap-3 border-t border-borda pt-4"
        key={lead.atualizado_em}
      >
        <fieldset disabled={!podeEscrever || pendente} className="flex flex-col gap-3">
          <div className="space-y-1.5">
            <Label htmlFor={`nome-${lead.id}`}>Nome</Label>
            <Input id={`nome-${lead.id}`} name="nome" defaultValue={lead.nome} required maxLength={120} className="h-11" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`telefone-${lead.id}`}>Telefone</Label>
            <Input id={`telefone-${lead.id}`} name="telefone" type="tel" inputMode="tel" defaultValue={lead.telefone ?? ""} placeholder="(11) 98888-0000" className="h-11" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`email-${lead.id}`}>E-mail</Label>
            <Input id={`email-${lead.id}`} name="email" type="email" inputMode="email" defaultValue={lead.email ?? ""} className="h-11" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor={`valor-${lead.id}`}>Valor (R$)</Label>
              <Input id={`valor-${lead.id}`} name="valor" inputMode="decimal" defaultValue={lead.valor_estimado_centavos > 0 ? (lead.valor_estimado_centavos / 100).toFixed(2).replace(".", ",") : ""} placeholder="0,00" className="h-11" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`origem-${lead.id}`}>Origem</Label>
              <Input id={`origem-${lead.id}`} name="origem" defaultValue={lead.origem ?? ""} maxLength={60} placeholder="Instagram, indicação…" className="h-11" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`etiquetas-${lead.id}`}>Etiquetas</Label>
            <Input id={`etiquetas-${lead.id}`} name="etiquetas" defaultValue={lead.etiquetas.join(", ")} placeholder="vip, plano-anual" className="h-11" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`observacoes-${lead.id}`}>Observações</Label>
            <textarea id={`observacoes-${lead.id}`} name="observacoes" defaultValue={lead.observacoes ?? ""} maxLength={4000} className={CLASSE_AREA} />
          </div>
          {podeEscrever ? (
            <Button type="submit" className="h-11 self-end px-4">
              Salvar
            </Button>
          ) : null}
        </fieldset>
      </form>

      {podeEscrever ? (
        <div className="flex flex-wrap gap-2 border-t border-borda pt-4">
          {lead.status === "arquivado" ? (
            <Button type="button" variant="outline" className="h-11 px-4" disabled={pendente} onClick={() => fazer(() => reativarLead(lead.id), "Lead reativado.")}>
              Reativar
            </Button>
          ) : (
            <Button type="button" variant="outline" className="h-11 px-4" disabled={pendente} onClick={() => fazer(() => arquivarLead(lead.id), "Lead arquivado.")}>
              Arquivar
            </Button>
          )}
          {podeApagar ? (
            <ConfirmarAcao
              rotulo="Apagar"
              titulo={`Apagar ${lead.nome}?`}
              texto="Some o lead, as notas, a conversa e a linha do tempo. Não dá para desfazer. Se só não quer mais ver no quadro, arquive."
              acao={() => apagarLead(lead.id)}
              aoConcluir={() => {
                toast.success("Lead apagado.");
                router.push("/crm/leads");
              }}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
