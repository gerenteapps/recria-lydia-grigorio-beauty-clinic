"use client";

import { useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Hand, NotebookPen, Phone, UserRound, UserRoundCog, X } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { iniciais, telefoneBonito } from "@/lib/utils/formatos";
import { moverLead } from "@/modulos/crm/acoes";
import { alterarIaNoLead, assumirLead, transferirLead } from "@/modulos/crm/conversa";
import { estadoDaIaNoLead, type EstadoDaIa } from "@/lib/crm/card";
import type { Etapa, Funil, Lead } from "@/modulos/crm/dal";
import { CLASSE_CAMPO, type PessoaDaEquipe } from "../campos";
import type { AbaDoPainel } from "./tipos";

// O topo do card do lead, no padrão do Venttur. Linha 1: voltar (celular) ou fechar (computador), a
// foto do WhatsApp, o nome, o telefone (wa.me), a chave da IA neste contato e Ligar. Linha 2 (no
// celular rola de lado): o funil (só com mais de um), a etapa, quem atende, Perfil, Nota, Assumir e
// Transferir. A coluna da conversa é um contêiner (@container/card): estreita (o painel aberto), os
// botões ficam só com o ícone (o nome segue no aria-label e no title).

export function CabecalhoDoCard({
  lead,
  funis,
  equipe,
  usuario,
  podeEscrever,
  iaDaEmpresaLigada,
  agora,
  voltarPara,
  aoAbrirPainel,
}: {
  lead: Lead;
  funis: (Funil & { etapas: Etapa[] })[];
  equipe: PessoaDaEquipe[];
  usuario: { id: string; papel: string };
  podeEscrever: boolean;
  iaDaEmpresaLigada: boolean;
  agora: Date;
  voltarPara: string;
  aoAbrirPainel: (aba: AbaDoPainel, focarNota?: boolean) => void;
}) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const ia = estadoDaIaNoLead(lead, iaDaEmpresaLigada, agora);
  const funilAtual = funis.find((f) => f.id === lead.funil_id);
  const etapas = funilAtual?.etapas ?? [];
  const digitos = (lead.telefone ?? "").replace(/\D/g, "");
  const ehAdmin = usuario.papel === "admin";
  const souDono = lead.responsavel_id === usuario.id;
  const podeAssumir = podeEscrever && !souDono && (!lead.responsavel_id || ehAdmin);
  const podeTransferir = podeEscrever && (souDono || ehAdmin);
  const destinos = equipe.filter((p) => p.ativo && p.id !== lead.responsavel_id);

  function fazer(acao: () => Promise<{ ok: boolean; erro?: string }>, sucesso: string) {
    iniciar(async () => {
      const r = await acao();
      if (r.ok) {
        toast.success(sucesso);
        router.refresh();
      } else toast.error(r.erro ?? "Não deu certo.");
    });
  }

  return (
    <header className="flex flex-col gap-2 border-b border-borda bg-superficie px-3 py-2.5 md:px-4" aria-busy={pendente || undefined}>
      <div className="flex items-center gap-2 md:gap-3">
        <Button variant="ghost" size="icon" className="size-11 shrink-0 md:hidden" render={<Link href={voltarPara} aria-label="Voltar" />}>
          <ArrowLeft aria-hidden />
        </Button>
        <Avatar className="size-11 shrink-0">
          {lead.foto_url ? <AvatarImage src={lead.foto_url} alt="" /> : null}
          <AvatarFallback className="bg-destaque-suave text-sm font-medium text-primario-texto">{iniciais(lead.nome)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-medium text-texto md:text-lg" data-testid="nome-do-lead">
            {lead.nome}
          </h1>
          {lead.telefone ? (
            digitos.length >= 10 ? (
              <a href={`https://wa.me/${digitos}`} target="_blank" rel="noopener noreferrer" className="text-sm whitespace-nowrap text-texto-secundario underline-offset-4 hover:underline">
                {telefoneBonito(lead.telefone)}
              </a>
            ) : (
              <p className="text-sm whitespace-nowrap text-texto-secundario">{telefoneBonito(lead.telefone)}</p>
            )
          ) : (
            <p className="text-sm text-texto-secundario">Sem telefone</p>
          )}
        </div>
        <ChaveDaIa className="hidden md:flex" leadId={lead.id} ia={ia} iaDaEmpresaLigada={iaDaEmpresaLigada} podeEscrever={podeEscrever} />
        {lead.telefone ? (
          <Button variant="outline" className="h-11 shrink-0 px-3" title="Ligar" render={<a href={`tel:${lead.telefone}`} aria-label="Ligar" />}>
            <Phone aria-hidden /> <span className="hidden @3xl/card:inline">Ligar</span>
          </Button>
        ) : null}
        <Button variant="ghost" size="icon" className="hidden size-11 shrink-0 md:inline-flex" render={<Link href={voltarPara} aria-label="Fechar o card" />}>
          <X aria-hidden />
        </Button>
      </div>

      <div className="rolagem-sem-barra -mx-3 flex items-center gap-2 overflow-x-auto px-3 md:mx-0 md:flex-wrap md:px-0" role="toolbar" aria-label="Ações do lead">
        <ChaveDaIa className="flex md:hidden" leadId={lead.id} ia={ia} iaDaEmpresaLigada={iaDaEmpresaLigada} podeEscrever={podeEscrever} />
        {funis.length > 1 ? (
          <>
            <label className="sr-only" htmlFor={`funil-${lead.id}`}>
              Funil
            </label>
            <select
              id={`funil-${lead.id}`}
              className={cn(CLASSE_CAMPO, "w-auto max-w-48 shrink-0")}
              value={lead.funil_id}
              disabled={!podeEscrever || pendente}
              onChange={(e) => {
                const destino = funis.find((f) => f.id === e.target.value);
                const primeira = destino?.etapas[0];
                if (!destino || !primeira) return toast.error("Esse funil não tem etapas.");
                fazer(() => moverLead(lead.id, primeira.id), `Movido para o funil ${destino.nome}.`);
              }}
            >
              {funis.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
            </select>
          </>
        ) : null}
        <label className="sr-only" htmlFor={`etapa-${lead.id}`}>
          Etapa
        </label>
        <select
          id={`etapa-${lead.id}`}
          className={cn(CLASSE_CAMPO, "w-auto max-w-48 shrink-0")}
          value={lead.etapa_id}
          disabled={!podeEscrever || pendente || lead.status === "arquivado"}
          onChange={(e) => fazer(() => moverLead(lead.id, e.target.value), `Movido para ${etapas.find((x) => x.id === e.target.value)?.nome ?? "a etapa"}.`)}
        >
          {etapas.map((x) => (
            <option key={x.id} value={x.id}>
              {x.nome}
            </option>
          ))}
        </select>
        <span className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-chip border border-borda px-3 text-sm text-texto-secundario" data-testid="quem-atende">
          <UserRound className="size-4" aria-hidden />
          {lead.responsavel ? `Em atendimento por ${souDono ? "você" : lead.responsavel.nome}` : "Sem responsável"}
        </span>
        <div className="flex shrink-0 items-center gap-1.5 md:ml-auto">
          <Button type="button" variant="outline" className="h-11 px-3" aria-label="Perfil" title="Perfil" onClick={() => aoAbrirPainel("perfil")}>
            <UserRound aria-hidden /> <span className="hidden @3xl/card:inline">Perfil</span>
          </Button>
          <Button type="button" variant="outline" className="h-11 px-3" aria-label="Nota" title="Nota" onClick={() => aoAbrirPainel("notas", true)}>
            <NotebookPen aria-hidden /> <span className="hidden @3xl/card:inline">Nota</span>
          </Button>
          {podeAssumir ? (
            <Button type="button" variant="outline" className="h-11 px-3 text-primario-texto" disabled={pendente} onClick={() => fazer(() => assumirLead(lead.id), "Agora o lead é seu.")}>
              <Hand aria-hidden /> Assumir
            </Button>
          ) : null}
          {podeTransferir && destinos.length > 0 ? (
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button type="button" variant="outline" className="h-11 px-3" aria-label="Transferir" title="Transferir" disabled={pendente} />}>
                <UserRoundCog aria-hidden /> <span className="hidden @3xl/card:inline">Transferir</span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {/* o rótulo do base-ui só vive dentro de um grupo (sem ele, abrir o menu quebra a tela) */}
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Transferir para</DropdownMenuLabel>
                  {destinos.map((p) => (
                    <DropdownMenuItem key={p.id} onClick={() => fazer(() => transferirLead(lead.id, p.id), `Transferido para ${p.nome}.`)}>
                      {p.nome}
                      {p.id === usuario.id ? " (você)" : ""}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>
    </header>
  );
}

function ChaveDaIa({ leadId, ia, iaDaEmpresaLigada, podeEscrever, className }: { leadId: string; ia: EstadoDaIa; iaDaEmpresaLigada: boolean; podeEscrever: boolean; className?: string }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const id = `ia-${leadId}`;
  return (
    <div className={cn("h-11 shrink-0 items-center gap-2 rounded-chip border border-borda px-3", ia.ligada ? "bg-sucesso/10" : "bg-superficie-2/60", className)} data-testid="chave-da-ia" data-ligada={ia.ligada}>
      <label htmlFor={id} className="text-sm whitespace-nowrap text-texto" title={ia.rotulo}>
        <span className="@3xl/card:hidden">{ia.curto}</span>
        <span className="hidden @3xl/card:inline">{ia.rotulo}</span>
      </label>
      <Switch
        id={id}
        checked={ia.ligada}
        disabled={!podeEscrever || !iaDaEmpresaLigada || pendente}
        onCheckedChange={(ligar) =>
          iniciar(async () => {
            // o rótulo da chave já mostra a mudança: sem aviso de sucesso (ele cobriria o topo do card)
            const r = await alterarIaNoLead(leadId, ligar ? "ligar" : "desligar");
            if (!r.ok) toast.error(r.erro);
            else router.refresh();
          })
        }
        aria-label={ia.ligada ? "Desligar a IA neste contato" : "Ligar a IA neste contato"}
      />
    </div>
  );
}
