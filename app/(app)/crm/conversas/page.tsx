import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { redirect } from "next/navigation";
import { Bot, Search } from "lucide-react";
import { AbasDoModulo } from "@/components/layout/AbasDoModulo";
import { Cabecalho } from "@/components/layout/Cabecalho";
import { EstadoVazio } from "@/components/layout/EstadoVazio";
import { comParametros } from "@/components/crm/campos";
import { Input } from "@/components/ui/input";
import { exigirUsuario } from "@/lib/auth/sessao";
import { hrefDoCard } from "@/lib/crm/card";
import { cn } from "@/lib/utils";
import { iniciais, plural, tempoRelativo } from "@/lib/utils/formatos";
import { formatarTelefone } from "@/lib/whatsapp/telefone";
import { caixaDeConversas } from "@/modulos/crm/conversa-dal";

export const metadata: Metadata = { title: "Conversas" };

function primeiro(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

// /crm/conversas · a caixa de entrada do WhatsApp (0010): os leads com mensagem, da mais recente
// para a mais antiga, com as não lidas marcadas. Cada uma abre o card do lead em página inteira (o
// ?lead=<id> antigo redireciona para ele); ?filtro=nao-lidas mostra só as que esperam resposta; ?q= busca por nome ou telefone.
export default async function PaginaDasConversas({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const soNaoLidas = primeiro(sp.filtro) === "nao-lidas";
  const busca = primeiro(sp.q) ?? "";
  const atuais = Object.fromEntries(Object.entries(sp).map(([k, v]) => [k, primeiro(v)]));
  const volta = comParametros("/crm/conversas", atuais, { lead: null, aba: null });
  const leadPedido = primeiro(sp.lead);
  if (leadPedido) redirect(hrefDoCard(leadPedido, volta));
  // o usuário e a caixa juntos (a RLS já limita à empresa)
  const [, conversas] = await Promise.all([exigirUsuario(), caixaDeConversas({ soNaoLidas, busca })]);
  const naoLidas = conversas.filter((c) => c.nao_lidas > 0).length;
  const agora = new Date();

  return (
    <>
      <Cabecalho
        modulo="CRM"
        titulo="Conversas"
        subtitulo={`${plural(conversas.length, "conversa", "conversas")}${naoLidas ? ` · ${plural(naoLidas, "esperando resposta", "esperando resposta")}` : ""}`}
        abas={<AbasDoModulo modulo="crm" />}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <nav aria-label="Filtrar conversas" className="flex gap-2">
          {[
            { rotulo: "Todas", href: comParametros("/crm/conversas", atuais, { filtro: null, lead: null, aba: null }), ativo: !soNaoLidas },
            { rotulo: "Não lidas", href: comParametros("/crm/conversas", atuais, { filtro: "nao-lidas", lead: null, aba: null }), ativo: soNaoLidas },
          ].map((f) => (
            <Link
              key={f.rotulo}
              href={f.href}
              aria-current={f.ativo ? "page" : undefined}
              className={cn("inline-flex h-11 items-center rounded-chip border px-4 text-sm", f.ativo ? "border-primario bg-primario/10 font-medium text-texto" : "border-borda bg-superficie text-texto-secundario hover:text-texto")}
            >
              {f.rotulo}
            </Link>
          ))}
        </nav>
        <form action="/crm/conversas" className="relative ml-auto w-full sm:w-72">
          {soNaoLidas ? <input type="hidden" name="filtro" value="nao-lidas" /> : null}
          <label htmlFor="busca-conversas" className="sr-only">
            Buscar por nome ou telefone
          </label>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-texto-secundario" aria-hidden />
          <Input id="busca-conversas" name="q" defaultValue={busca} placeholder="Buscar por nome ou telefone" className="pl-9" />
        </form>
      </div>

      {conversas.length === 0 ? (
        <EstadoVazio
          icone="message-circle"
          titulo={busca || soNaoLidas ? "Nenhuma conversa com esse filtro" : "Nenhuma conversa ainda"}
          texto={busca || soNaoLidas ? "Tente outra busca ou veja todas." : "Quando alguém mandar mensagem para o WhatsApp do sistema, a conversa aparece aqui e o contato vira lead no funil."}
        />
      ) : (
        <ul className="divide-y divide-borda overflow-hidden rounded-cartao border border-borda bg-superficie shadow-cartao" data-testid="caixa-de-conversas">
          {conversas.map((c) => {
            const pausada = c.ia_pausada_ate && new Date(c.ia_pausada_ate).getTime() > agora.getTime();
            return (
              <li key={c.id}>
                <Link
                  href={hrefDoCard(c.id, volta)}
                  scroll={false}
                  className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors duration-(--dur-cor) hover:bg-superficie-2/60"
                  data-testid="conversa"
                  aria-label={`${c.nome}${c.nao_lidas ? `, ${plural(c.nao_lidas, "mensagem não lida", "mensagens não lidas")}` : ""}`}
                >
                  <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-primario/10 text-sm font-medium text-primario-texto">
                    {iniciais(c.nome)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className={cn("truncate text-sm text-texto", c.nao_lidas > 0 && "font-semibold")}>{c.nome}</span>
                      <span className="shrink-0 text-xs text-texto-secundario">{tempoRelativo(c.ultima_mensagem_em, agora)}</span>
                    </span>
                    <span className="mt-0.5 flex items-center justify-between gap-2">
                      <span className="truncate text-sm text-texto-secundario">{c.ultima_mensagem_texto ?? formatarTelefone(c.telefone_chave)}</span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {pausada ? (
                          <span className="inline-flex items-center gap-1 rounded-chip bg-superficie-2 px-2 py-0.5 text-[11px] text-texto-secundario">
                            <Bot className="size-3" aria-hidden /> IA pausada
                          </span>
                        ) : null}
                        {c.nao_lidas > 0 ? (
                          <span className="grid min-w-5 place-items-center rounded-full bg-primario px-1.5 text-[11px] font-semibold text-sobre-primario" aria-hidden>
                            {c.nao_lidas > 99 ? "99+" : c.nao_lidas}
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

    </>
  );
}
