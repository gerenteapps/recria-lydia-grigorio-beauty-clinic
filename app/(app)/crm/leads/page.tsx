import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { redirect } from "next/navigation";
import { X } from "lucide-react";
import { AbasDoModulo } from "@/components/layout/AbasDoModulo";
import { Cabecalho } from "@/components/layout/Cabecalho";
import { EstadoVazio } from "@/components/layout/EstadoVazio";
import { comParametros } from "@/components/crm/campos";
import { Filtros } from "@/components/crm/Filtros";
import { NovoLead } from "@/components/crm/NovoLead";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { equipe, exigirUsuario } from "@/lib/auth/sessao";
import { hrefDoCard } from "@/lib/crm/card";
import { cn } from "@/lib/utils";
import { iniciais, moeda, plural, telefoneBonito, tempoRelativo } from "@/lib/utils/formatos";
import { DIAS_SEM_RESPOSTA, funilEscolhido, funis, listarLeads, origensUsadas, STATUS_ROTULO, todasAsEtapas, type StatusLead } from "@/modulos/crm/dal";
import { pode } from "@/modulos/registro";

export const metadata: Metadata = { title: "Leads" };

const STATUS_VALIDOS = ["ativo", "ganho", "perdido", "arquivado", "todos"] as const;
const COR_DO_STATUS: Record<StatusLead, string> = { ativo: "bg-info/10 text-info-texto", ganho: "bg-sucesso/10 text-sucesso-texto", perdido: "bg-erro/10 text-erro-texto", arquivado: "bg-superficie-2 text-texto-secundario" };

function primeiro(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

// /crm/leads · lista com busca (nome, telefone, e-mail), responsável e status. O lead abre no card em
// página inteira (/crm/leads/[id]); o ?lead=<id> antigo redireciona para ele. ?parados=1 é o "Leads sem resposta" do Início: ativos parados na
// mesma etapa há mais de 3 dias.
export default async function PaginaDosLeads({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const statusPedido = primeiro(sp.status);
  const status = (STATUS_VALIDOS as readonly string[]).includes(statusPedido ?? "") ? (statusPedido as StatusLead | "todos") : null;
  const atuais = Object.fromEntries(Object.entries(sp).map(([k, v]) => [k, primeiro(v)]));
  const leadPedido = primeiro(sp.lead);
  if (leadPedido) redirect(hrefDoCard(leadPedido, comParametros("/crm/leads", atuais, { lead: null, aba: null })));
  const parados = primeiro(sp.parados) === "1";
  // o usuário junto das consultas (a RLS já limita à empresa)
  const [usuario, leads, etapas, pessoas, listaDeFunis, origens] = await Promise.all([
    exigirUsuario(),
    listarLeads({ q: primeiro(sp.q), status, responsavelId: primeiro(sp.resp), parados }),
    todasAsEtapas(),
    equipe(),
    funis(),
    origensUsadas(),
  ]);
  const nomeDaEtapa = new Map(etapas.map((e) => [e.id, e.nome]));
  const funilPadrao = funilEscolhido(listaDeFunis, null);
  // as etapas do funil padrão já vieram em todasAsEtapas (sem outra ida ao banco)
  const etapasDoPadrao = funilPadrao ? etapas.filter((e) => e.funil_id === funilPadrao.id).sort((a, b) => a.posicao - b.posicao) : [];
  const equipeLeve = pessoas.map((p) => ({ id: p.id, nome: p.nome, ativo: p.ativo }));
  const podeEscrever = pode(usuario, "crm.lead.escrever");
  const agora = new Date();
  const hrefDoLead = (id: string) => hrefDoCard(id, comParametros("/crm/leads", atuais, { lead: null, aba: null }));
  const filtrando = Boolean(primeiro(sp.q) || primeiro(sp.resp) || status || parados);

  return (
    <>
      <Cabecalho
        modulo="CRM"
        titulo="Leads"
        subtitulo={leads.length >= 200 ? "Mostrando os 200 mais recentes. Use a busca para achar os outros." : plural(leads.length, "lead", "leads")}
        acoes={podeEscrever ? <NovoLead etapas={etapasDoPadrao} equipe={equipeLeve} usuarioId={usuario.id} origens={origens} /> : undefined}
        abas={<AbasDoModulo modulo="crm" />}
      />
      {parados && (
        <p className="mb-3 flex flex-wrap items-center gap-2 text-sm text-texto-secundario">
          <span className="inline-flex h-8 items-center gap-2 rounded-chip border border-destaque-suave-borda bg-destaque-suave px-3 text-[13px] font-medium text-texto">
            Sem resposta: parados na etapa há mais de {DIAS_SEM_RESPOSTA} dias
            <Link href={comParametros("/crm/leads", atuais, { parados: null })} aria-label="Tirar o filtro de leads sem resposta" className="-mr-1 grid size-6 place-items-center rounded-chip text-texto-secundario hover:bg-superficie hover:text-texto">
              <X className="size-3.5" aria-hidden />
            </Link>
          </span>
        </p>
      )}
      <Filtros equipe={equipeLeve} mostrarStatus usuarioId={usuario.id} />

      {leads.length === 0 ? (
        <EstadoVazio
          icone="users"
          titulo={filtrando ? "Nenhum lead com esses filtros" : "Nenhum lead ainda"}
          texto={filtrando ? "Tente outra busca ou limpe os filtros." : "Crie o primeiro lead pelo botão Novo lead ou pelo quadro."}
          acao={
            filtrando ? (
              <Link href="/crm/leads" className="text-sm font-medium text-primary-texto underline-offset-4 hover:underline">
                Limpar filtros
              </Link>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Celular: cartões */}
          <ul className="space-y-2 md:hidden">
            {leads.map((lead) => (
              <li key={lead.id}>
                <Link href={hrefDoLead(lead.id)} scroll={false} className="flex min-h-16 items-center gap-3 rounded-dentro border bg-card p-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-semibold text-primary-texto" aria-hidden>
                    {iniciais(lead.nome)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{lead.nome}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {nomeDaEtapa.get(lead.etapa_id) ?? "—"}
                      {lead.responsavel?.nome ? ` · ${lead.responsavel.nome}` : ""}
                    </span>
                  </span>
                  <span className="text-right">
                    {lead.valor_estimado_centavos > 0 && <span className="block text-xs text-texto-secundario tabular-nums">{moeda(lead.valor_estimado_centavos, { semCentavos: true })}</span>}
                    <span className={cn("mt-0.5 inline-block rounded-selo px-2 py-0.5 text-[11px] font-medium", COR_DO_STATUS[lead.status])}>{STATUS_ROTULO[lead.status]}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          {/* Desktop: tabela */}
          <div className="hidden overflow-hidden rounded-cartao border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Etapa</TableHead>
                  <TableHead>Responsável</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Atualizado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {leads.map((lead) => (
                  <TableRow key={lead.id}>
                    <TableCell className="max-w-72">
                      <Link href={hrefDoLead(lead.id)} scroll={false} className="block truncate font-medium underline-offset-4 hover:underline">
                        {lead.nome}
                      </Link>
                      <span className="block truncate text-xs text-muted-foreground">{[telefoneBonito(lead.telefone), lead.email].filter(Boolean).join(" · ") || lead.origem || ""}</span>
                    </TableCell>
                    <TableCell>{nomeDaEtapa.get(lead.etapa_id) ?? "—"}</TableCell>
                    <TableCell className="text-muted-foreground">{lead.responsavel?.nome ?? "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{lead.valor_estimado_centavos > 0 ? moeda(lead.valor_estimado_centavos, { semCentavos: true }) : "—"}</TableCell>
                    <TableCell>
                      <span className={cn("rounded-selo px-2 py-0.5 text-xs font-medium", COR_DO_STATUS[lead.status])}>{STATUS_ROTULO[lead.status]}</span>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{tempoRelativo(lead.atualizado_em, agora)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}

    </>
  );
}
