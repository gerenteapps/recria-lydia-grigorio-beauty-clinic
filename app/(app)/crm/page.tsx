import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { redirect } from "next/navigation";
import { AbasDoModulo } from "@/components/layout/AbasDoModulo";
import { Cabecalho } from "@/components/layout/Cabecalho";
import { EstadoVazio } from "@/components/layout/EstadoVazio";
import { Filtros } from "@/components/crm/Filtros";
import { Kanban } from "@/components/crm/Kanban";
import { NovoLead } from "@/components/crm/NovoLead";
import { equipe, exigirUsuario } from "@/lib/auth/sessao";
import { comParametros } from "@/components/crm/campos";
import { hrefDoCard } from "@/lib/crm/card";
import { moeda, plural } from "@/lib/utils/formatos";
import { etapasDoFunil, funilEscolhido, funis, leadsDoFunil, origensUsadas } from "@/modulos/crm/dal";
import { pode } from "@/modulos/registro";

export const metadata: Metadata = { title: "CRM" };

function primeiro(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

// /crm · o quadro do funil (padrão ou ?funil=). Filtros na URL (?q=, ?resp=). O card do lead abre em
// página inteira (/crm/leads/[id]); o ?lead=<id> antigo redireciona para ele.
export default async function PaginaDoCrm({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // o usuário, os parâmetros e os funis juntos (a RLS já limita à empresa)
  const [usuario, sp, listaDeFunis] = await Promise.all([exigirUsuario(), searchParams, funis()]);
  const atuais = Object.fromEntries(Object.entries(sp).map(([k, v]) => [k, primeiro(v)]));
  const leadPedido = primeiro(sp.lead);
  if (leadPedido) redirect(hrefDoCard(leadPedido, comParametros("/crm", atuais, { lead: null, aba: null })));
  const funil = funilEscolhido(listaDeFunis, primeiro(sp.funil));

  if (!funil) {
    return (
      <>
        <Cabecalho modulo="CRM" titulo="Seus negócios" abas={<AbasDoModulo modulo="crm" />} />
        <EstadoVazio
          icone="kanban"
          titulo="Nenhum funil ainda"
          texto="O funil é o quadro com as etapas da sua venda. Crie o primeiro para começar."
          acao={
            usuario.papel === "admin" ? (
              <Link href="/crm/funis" className="text-sm font-medium text-primary-texto underline-offset-4 hover:underline">
                Criar um funil
              </Link>
            ) : undefined
          }
        />
      </>
    );
  }

  const [etapas, leads, pessoas, origens] = await Promise.all([
    etapasDoFunil(funil.id),
    leadsDoFunil(funil.id, { responsavelId: primeiro(sp.resp), busca: primeiro(sp.q) }),
    equipe(),
    origensUsadas(),
  ]);
  const abertos = leads.filter((l) => l.status === "ativo");
  const emNegociacao = abertos.reduce((s, l) => s + (Number(l.valor_estimado_centavos) || 0), 0);
  const equipeLeve = pessoas.map((p) => ({ id: p.id, nome: p.nome, ativo: p.ativo }));
  const podeEscrever = pode(usuario, "crm.lead.escrever");
  const agoraIso = new Date().toISOString();

  return (
    <>
      <Cabecalho
        modulo="CRM"
        titulo={listaDeFunis.length > 1 ? funil.nome : "Seus negócios"}
        subtitulo={`${plural(abertos.length, "negócio aberto", "negócios abertos")}${emNegociacao > 0 ? ` · ${moeda(emNegociacao, { semCentavos: true })} em negociação` : ""}`}
        acoes={podeEscrever ? <NovoLead etapas={etapas} equipe={equipeLeve} usuarioId={usuario.id} origens={origens} abertoInicial={primeiro(sp.novo) === "1"} /> : undefined}
        contadores={etapas.map((e) => ({ rotulo: e.nome, valor: leads.filter((l) => l.etapa_id === e.id).length }))}
        contadoresNoCelular={false}
        abas={<AbasDoModulo modulo="crm" />}
      />
      <Filtros equipe={equipeLeve} funis={listaDeFunis} funilAtualId={funil.id} usuarioId={usuario.id} />
      <Kanban etapas={etapas} leads={leads} podeEscrever={podeEscrever} agoraIso={agoraIso} />
    </>
  );
}
