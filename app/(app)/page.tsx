import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Plus } from "lucide-react";
import { AbasDoInicio } from "@/components/inicio/AbasDoInicio";
import { NumeroDoInicio } from "@/components/inicio/CartaoKpi";
import { PedeAtencao } from "@/components/inicio/PedeAtencao";
import { SecaoHoje } from "@/components/inicio/SecaoHoje";
import { UltimosPagamentos } from "@/components/inicio/UltimosPagamentos";
import { buttonVariants } from "@/components/ui/button";
import { empresaAtual, exigirUsuario } from "@/lib/auth/sessao";
import { intervaloDoPeriodo, lerPeriodo } from "@/lib/inicio/periodo";
import { lerConfig } from "@/lib/recria/config";
import { criarClienteServidor } from "@/lib/supabase/server";
import { comArtigo, primeiroNome, saudacao } from "@/lib/utils/formatos";
import { moduloHabilitado, painelDoInicio, pode } from "@/modulos/registro";

export const metadata: Metadata = { title: "Início" };

const FUSO = "America/Sao_Paulo";

// Início = a Home do workspace do ecomflow: a data, "Boa tarde, Ana", quantos itens pedem atenção
// (em vermelho, âncora para o bloco), as abas de período (?periodo=), os 4 números brancos com
// variação e sparkline, "Pede atenção", "Hoje" e "Últimos pagamentos". Módulo desligado ou que
// falhar some sem derrubar a página.
export default async function PaginaInicio({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [usuario, sp] = await Promise.all([exigirUsuario(), searchParams]);
  const supabase = await criarClienteServidor();
  const agora = new Date();
  const config = lerConfig();
  const periodo = lerPeriodo(sp.periodo);
  const intervalo = intervaloDoPeriodo(periodo, agora);
  const [painel, empresa] = await Promise.all([
    painelDoInicio({ empresaId: usuario.empresa_id, usuarioId: usuario.id, agora, supabase, periodo, intervalo }, config),
    empresaAtual().catch(() => null),
  ]);
  const dataDeHoje = agora.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: FUSO });
  const nomeDaEmpresa = empresa?.nome || config.nome;
  const pendentes = painel.atencao.reduce((soma, item) => soma + item.quantidade, 0);
  const podeCriarLead = moduloHabilitado("crm", config) && pode(usuario, "crm.lead.escrever");

  return (
    <div className="flex flex-col gap-6 md:gap-7">
      <header className="flex flex-col gap-2">
        <p className="text-[11px] font-medium tracking-[0.1em] text-texto-secundario uppercase">{dataDeHoje}</p>
        <h1 className="font-titulos text-[28px] leading-tight font-normal tracking-[-0.03em] text-texto md:text-[34px]">
          {saudacao(agora)}, {primeiroNome(usuario.nome) || "tudo bem"}
        </h1>
        <p className="text-sm text-texto-secundario">
          Veja como {comArtigo(nomeDaEmpresa)} está hoje
          {painel.atencao.length > 0 && (
            <>
              {" — "}
              {pendentes > 0 ? (
                <a href="#atencao" className="font-medium text-erro underline underline-offset-4">
                  {pendentes === 1 ? "1 item pede atenção" : `${pendentes} itens pedem atenção`}
                </a>
              ) : (
                <span className="text-sucesso">nada pede atenção</span>
              )}
            </>
          )}
          .
        </p>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <AbasDoInicio periodo={periodo} />
        {podeCriarLead && (
          <Link href="/crm?novo=1" className={buttonVariants({ size: "sm", className: "h-10 px-4 max-sm:h-11" })}>
            <Plus aria-hidden /> Novo lead
          </Link>
        )}
      </div>

      <section aria-labelledby="titulo-kpis">
        <h2 id="titulo-kpis" className="sr-only">
          Números do período ({intervalo.rotulo})
        </h2>
        {painel.kpis.length > 0 ? (
          <ul className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
            {painel.kpis.map((kpi) => (
              <li key={kpi.id} className="flex [&>*]:flex-1">
                <NumeroDoInicio kpi={kpi} intervalo={intervalo} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-cartao border border-borda bg-superficie-2/60 px-4 py-6 text-center text-sm text-texto-secundario">Os números aparecem aqui assim que houver leads, tarefas ou assinaturas.</p>
        )}
      </section>

      <PedeAtencao itens={painel.atencao} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[3fr_2fr]">
        <SecaoHoje
          itens={painel.hoje}
          disponivel={painel.temHoje}
          link={moduloHabilitado("agenda", config) ? { href: "/agenda", rotulo: "Abrir a agenda" } : moduloHabilitado("atividades", config) ? { href: "/atividades", rotulo: "Abrir as tarefas" } : undefined}
        />
        <UltimosPagamentos pagamentos={painel.pagamentos} disponivel={painel.temPagamentos} />
      </div>
    </div>
  );
}
