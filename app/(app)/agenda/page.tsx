import type { Metadata } from "next";
import { exigirUsuario } from "@/lib/auth/sessao";
import { pode } from "@/modulos/registro";
import { chaveDoDia, diaCivilNoFuso, diaDaChave, inicioDaSemana, inicioDoDia, somarDias } from "@/lib/agenda/fuso";
import { fusoDaEmpresa } from "@/lib/agenda/fuso-da-empresa";
import { listarCompromissos, listarFaltas, listarPessoas, regraEfetiva } from "@/modulos/agenda/dal";
import { PERMISSOES_AGENDA } from "@/modulos/agenda/manifest";
import { ListaDeFaltas } from "@/components/agenda/ListaDeFaltas";
import { PainelDaAgenda } from "@/components/agenda/PainelDaAgenda";

export const metadata: Metadata = { title: "Agenda" };

// /agenda?dia=2026-06-10&visao=semana · carrega a semana inteira (segunda a domingo) do dia
// pedido: serve o dia com swipe no celular e as abas Dia/Semana no desktop sem outra ida.
// ?faltas=1 (o "Faltas na agenda" do Início) mostra antes a lista das faltas dos últimos 30 dias.

const DIAS_DE_FALTAS = 30;

function primeiro(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export default async function PaginaDaAgenda({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // o usuário, os parâmetros e o fuso juntos; os compromissos dependem do fuso
  const [usuario, params, fuso] = await Promise.all([exigirUsuario(), searchParams, fusoDaEmpresa()]);
  const hoje = diaCivilNoFuso(new Date(), fuso);
  const dia = diaDaChave(primeiro(params.dia)) ?? hoje;
  const visao = primeiro(params.visao) === "semana" ? "semana" : "dia";
  const segunda = inicioDaSemana(dia, fuso);
  const dias = Array.from({ length: 7 }, (_, i) => chaveDoDia(somarDias(segunda, i)));

  const comFaltas = primeiro(params.faltas) === "1";
  const [compromissos, pessoas, regra, faltas] = await Promise.all([
    listarCompromissos({ de: inicioDoDia(segunda, fuso), ate: inicioDoDia(somarDias(segunda, 7), fuso) }),
    listarPessoas(),
    regraEfetiva(usuario.id),
    comFaltas ? listarFaltas(DIAS_DE_FALTAS).catch(() => []) : Promise.resolve([]),
  ]);

  return (
    <PainelDaAgenda
      diaSelecionado={chaveDoDia(dia)}
      hoje={chaveDoDia(hoje)}
      diasDaSemana={dias}
      compromissos={compromissos}
      pessoas={pessoas}
      regra={regra}
      fuso={fuso}
      usuarioId={usuario.id}
      podeForcar={pode(usuario, PERMISSOES_AGENDA.forcar)}
      visao={visao}
      antes={comFaltas ? <ListaDeFaltas faltas={faltas} fuso={fuso} dias={DIAS_DE_FALTAS} /> : undefined}
    />
  );
}
