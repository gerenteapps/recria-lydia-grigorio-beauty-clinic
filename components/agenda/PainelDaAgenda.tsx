"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Cabecalho } from "@/components/layout/Cabecalho";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { chaveDoDia, diaCivilNoFuso, diaDaChave, formatarDiaLongo } from "@/lib/agenda/fuso";
import type { RegraAgenda } from "@/lib/agenda/regras";
import type { Compromisso, Pessoa } from "@/lib/agenda/tipos";
import { ListaDoDia } from "./ListaDoDia";
import { NovoCompromisso } from "./NovoCompromisso";
import { SeletorDeData } from "./SeletorDeData";
import { VisaoDia } from "./VisaoDia";
import { VisaoSemana } from "./VisaoSemana";

// A tela da Agenda. Recebe a semana carregada pelo servidor (7 dias, segunda a domingo) e o
// dia escolhido. Celular: um dia por vez com swipe; desktop: abas Dia e Semana. Toda
// navegação vira ?dia=…&visao=… (o servidor recarrega só quando a semana muda).

export type Visao = "dia" | "semana";

export function PainelDaAgenda({
  diaSelecionado,
  hoje,
  diasDaSemana,
  compromissos,
  pessoas,
  regra,
  fuso,
  usuarioId,
  podeForcar,
  visao,
  antes,
}: {
  diaSelecionado: string;
  hoje: string;
  diasDaSemana: string[];
  compromissos: Compromisso[];
  pessoas: Pessoa[];
  regra: RegraAgenda;
  fuso: string;
  usuarioId: string;
  podeForcar: boolean;
  visao: Visao;
  /** Algo entre o cabeçalho e o calendário (a lista de faltas de /agenda?faltas=1). */
  antes?: React.ReactNode;
}) {
  const router = useRouter();
  const [novoAberto, setNovoAberto] = useState(false);

  const porDia = useMemo(() => {
    const mapa = new Map<string, Compromisso[]>();
    for (const d of diasDaSemana) mapa.set(d, []);
    for (const c of compromissos) {
      const chave = chaveDoDia(diaCivilNoFuso(new Date(c.inicio_em), fuso));
      const lista = mapa.get(chave);
      if (lista) lista.push(c);
      else mapa.set(chave, [c]);
    }
    return mapa;
  }, [compromissos, diasDaSemana, fuso]);

  const civil = diaDaChave(diaSelecionado) ?? diaCivilNoFuso(new Date(), fuso);

  function navegar(dia: string, novaVisao: Visao = visao, substituir = false) {
    const url = `/agenda?dia=${dia}${novaVisao === "semana" ? "&visao=semana" : ""}`;
    if (substituir) router.replace(url, { scroll: false });
    else router.push(url, { scroll: false });
  }

  // Contadores da semana carregada, como os "New · Processed · In transit…" do ecomflow
  const daSemana = (status: Compromisso["status"][]) => compromissos.filter((c) => status.includes(c.status)).length;
  const doDia = porDia.get(diaSelecionado) ?? [];
  const titulo = formatarDiaLongo(civil, fuso);

  return (
    <div className="flex flex-col gap-4">
      <Cabecalho
        className="mb-1"
        modulo="Agenda"
        titulo={titulo.charAt(0).toUpperCase() + titulo.slice(1)}
        subtitulo={doDia.length === 0 ? "Nenhum compromisso neste dia." : `${doDia.length} ${doDia.length === 1 ? "compromisso" : "compromissos"} neste dia.`}
        acoes={<NovoCompromisso pessoas={pessoas} regra={regra} usuarioId={usuarioId} podeForcar={podeForcar} diaInicial={diaSelecionado} aberto={novoAberto} aoAbrir={setNovoAberto} />}
        contadores={[
          { rotulo: "Agendados na semana", valor: daSemana(["agendado"]) },
          { rotulo: "Confirmados", valor: daSemana(["confirmado"]) },
          { rotulo: "Realizados", valor: daSemana(["realizado"]) },
          { rotulo: "Faltas", valor: daSemana(["faltou"]), tom: daSemana(["faltou"]) > 0 ? "erro" : undefined },
        ]}
      />
      {antes}

      {/* Celular: um dia por vez, deslizando */}
      <div className="flex flex-col gap-3 md:hidden">
        <SeletorDeData dia={diaSelecionado} hoje={hoje} passo={1} aoMudar={(d) => navegar(d, "dia")} />
        <VisaoDia dias={diasDaSemana} diaSelecionado={diaSelecionado} porDia={porDia} fuso={fuso} aoMudarDia={(d) => navegar(d, "dia", true)} aoNovo={() => setNovoAberto(true)} />
      </div>

      {/* Desktop: Dia | Semana */}
      <div className="hidden md:block">
        <Tabs value={visao} onValueChange={(v) => navegar(diaSelecionado, v === "semana" ? "semana" : "dia")}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList className="h-11">
              <TabsTrigger value="dia" className="px-4">
                Dia
              </TabsTrigger>
              <TabsTrigger value="semana" className="px-4">
                Semana
              </TabsTrigger>
            </TabsList>
            <SeletorDeData dia={diaSelecionado} hoje={hoje} passo={visao === "semana" ? 7 : 1} aoMudar={(d) => navegar(d)} />
          </div>
          <TabsContent value="dia" className="pt-4">
            <ListaDoDia dia={civil} compromissos={porDia.get(diaSelecionado) ?? []} fuso={fuso} aoNovo={() => setNovoAberto(true)} />
          </TabsContent>
          <TabsContent value="semana" className="pt-4">
            <VisaoSemana dias={diasDaSemana} diaSelecionado={diaSelecionado} hoje={hoje} porDia={porDia} fuso={fuso} aoEscolherDia={(d) => navegar(d, "dia")} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
