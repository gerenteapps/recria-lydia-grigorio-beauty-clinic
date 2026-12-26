import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { ArrowRight, Clock, UserRoundX } from "lucide-react";
import { AbasDoInicio } from "@/components/inicio/AbasDoInicio";
import { NumeroDoInicio } from "@/components/inicio/CartaoKpi";
import { UsoDosModulos } from "@/components/admin/UsoDosModulos";
import { AbasDaAdministracao } from "@/components/layout/AbasDoModulo";
import { Cabecalho } from "@/components/layout/Cabecalho";
import { EstadoVazio } from "@/components/layout/EstadoVazio";
import { lerMetricas, linhasDosModulos, serieDeAcessos } from "@/lib/admin/metricas";
import { exigirAdmin } from "@/lib/auth/sessao";
import { intervaloDoPeriodo, lerPeriodo } from "@/lib/inicio/periodo";
import { lerConfig } from "@/lib/recria/config";
import { criarClienteServidor } from "@/lib/supabase/server";
import { dataCurta, plural, tempoRelativo } from "@/lib/utils/formatos";
import type { KpiDoPainel } from "@/modulos/tipos";

export const metadata: Metadata = { title: "Administração" };

// Administração › Visão geral: quem usa o sistema (pessoas, acessos, novos, sem acesso há 30 dias),
// o uso de cada módulo no período e as duas listas (últimos acessos, quem não entra). Os números
// vêm da RPC metricas_do_sistema (0009), em SQL, só para o admin e só da empresa dele.
export default async function PaginaDaAdministracao({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [, sp] = await Promise.all([exigirAdmin(), searchParams]);
  const agora = new Date();
  const periodo = lerPeriodo(sp.periodo);
  const intervalo = intervaloDoPeriodo(periodo, agora);
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("metricas_do_sistema", { p_de: intervalo.inicio.toISOString(), p_ate: intervalo.fim.toISOString() });
  if (error) console.error("[admin] metricas_do_sistema:", error.code, error.message);
  const m = error ? null : lerMetricas(data);
  const n = (v: number) => v.toLocaleString("pt-BR");

  const kpis: KpiDoPainel[] = m
    ? [
        {
          id: "admin.pessoas",
          rotulo: "Pessoas com acesso",
          valor: n(m.usuarios.ativos),
          detalhe: { texto: `${plural(m.usuarios.admins, "admin", "admins")} · ${plural(m.usuarios.membros, "membro", "membros")}`, tom: "neutro" },
          href: "/admin/usuarios",
        },
        {
          id: "admin.acessos",
          rotulo: "Acessos",
          doPeriodo: true,
          valor: n(m.acessos.total),
          atual: m.acessos.total,
          anterior: m.acessos.anterior,
          serie: serieDeAcessos(m.acessos.por_dia, intervalo),
          descricaoDaSerie: "acessos por dia",
        },
        {
          id: "admin.novos",
          rotulo: "Novos usuários",
          doPeriodo: true,
          valor: n(m.usuarios.novos_no_periodo),
          detalhe: m.usuarios.senha_temporaria > 0 ? { texto: `${n(m.usuarios.senha_temporaria)} ainda com senha temporária`, tom: "neutro" } : undefined,
        },
        {
          id: "admin.inativos",
          rotulo: "Sem acesso há 30 dias",
          valor: n(m.usuarios.sem_acesso_30d),
          detalhe: m.usuarios.sem_acesso_30d > 0 ? { texto: "veja a lista abaixo", tom: "erro" } : { texto: "todo mundo entrou", tom: "sucesso" },
          href: "#inativos",
        },
      ]
    : [];

  return (
    <div className="flex flex-col gap-6 md:gap-7">
      <Cabecalho modulo="Administração" abas={<AbasDaAdministracao />} titulo="Visão geral" subtitulo="Quem usa o sistema e o que cada módulo movimentou no período." />

      <AbasDoInicio periodo={periodo} />

      {!m ? (
        <p role="alert" className="rounded-cartao border border-erro/40 bg-erro/10 px-4 py-3 text-sm text-erro-texto">
          Não consegui ler as métricas agora. Se este sistema foi publicado antes da Administração existir, aplique a migration <code>0009_admin.sql</code> no banco.
        </p>
      ) : (
        <>
          <section aria-labelledby="titulo-pessoas">
            <h2 id="titulo-pessoas" className="sr-only">
              Pessoas e acessos ({intervalo.rotulo})
            </h2>
            <ul className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
              {kpis.map((kpi) => (
                <li key={kpi.id} className="flex [&>*]:flex-1">
                  <NumeroDoInicio kpi={kpi} intervalo={intervalo} />
                </li>
              ))}
            </ul>
          </section>

          <UsoDosModulos linhas={linhasDosModulos(m, lerConfig().modulos)} rotuloDoPeriodo={intervalo.rotulo} />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section aria-labelledby="titulo-ultimos" className="respiro-cartao flex flex-col rounded-cartao border border-borda bg-superficie shadow-cartao">
              <header className="flex items-center justify-between gap-3">
                <h2 id="titulo-ultimos" className="flex items-center gap-2 text-[15px] font-medium text-texto">
                  <Clock className="size-4 text-texto-secundario" aria-hidden /> Últimos acessos
                </h2>
              </header>
              {m.ultimos_acessos.length === 0 ? (
                <EstadoVazio compacto className="mt-3" icone="clock" titulo="Nenhum acesso registrado" texto="A lista começa a partir de agora, a cada login." />
              ) : (
                <ul className="mt-2 divide-y divide-borda">
                  {m.ultimos_acessos.map((a, i) => (
                    <li key={`${a.nome}-${a.em}-${i}`} className="flex min-h-11 items-center justify-between gap-3 py-2">
                      <span className="truncate text-sm font-medium text-texto">{a.nome}</span>
                      <time dateTime={a.em} className="shrink-0 text-xs text-texto-secundario">
                        {tempoRelativo(a.em, agora)}
                      </time>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section id="inativos" aria-labelledby="titulo-inativos" className="respiro-cartao flex scroll-mt-20 flex-col rounded-cartao border border-borda bg-superficie shadow-cartao">
              <header className="flex items-center justify-between gap-3">
                <h2 id="titulo-inativos" className="flex items-center gap-2 text-[15px] font-medium text-texto">
                  <UserRoundX className="size-4 text-texto-secundario" aria-hidden /> Sem acesso há 30 dias
                </h2>
                <Link href="/admin/usuarios" className="inline-flex min-h-6 items-center gap-1 rounded-sm text-xs font-medium text-primario-texto underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anel-foco">
                  Ver usuários <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              </header>
              {m.inativos.length === 0 ? (
                <EstadoVazio compacto tom="positivo" className="mt-3" icone="badge-check" titulo="Todo mundo entrou" texto="Nenhuma pessoa ativa está há mais de 30 dias sem acessar." />
              ) : (
                <ul className="mt-2 divide-y divide-borda">
                  {m.inativos.map((p) => (
                    <li key={p.id} className="flex min-h-11 items-center justify-between gap-3 py-2">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-texto">{p.nome}</span>
                        <span className="block truncate text-xs text-texto-secundario">{p.email}</span>
                      </span>
                      <span className="shrink-0 text-xs text-texto-secundario">{p.ultimo_login_em ? `último em ${dataCurta(p.ultimo_login_em)}` : "nunca entrou"}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
