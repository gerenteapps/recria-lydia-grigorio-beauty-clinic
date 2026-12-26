import type { Metadata } from "next";
import { exigirUsuario, idDoUsuario } from "@/lib/auth/sessao";
import { fusoDaEmpresa } from "@/lib/agenda/fuso-da-empresa";
import { agrupar } from "@/lib/atividades/agrupar";
import { listarAtividades, listarPessoas } from "@/modulos/atividades/dal";
import { ListaDeAtividades } from "@/components/atividades/ListaDeAtividades";

export const metadata: Metadata = { title: "Atividades" };

// /atividades?dono=eu|<uuid> · Hoje · Atrasadas · Próximas · Feitas, agrupadas no servidor
// com o fuso da empresa (nunca em UTC).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PaginaDasAtividades({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // o id vem do JWT: as atividades saem junto com a linha do usuário (a RLS já limita à empresa)
  const [usuarioId, params] = await Promise.all([idDoUsuario(), searchParams]);
  const dono = Array.isArray(params.dono) ? params.dono[0] : params.dono;
  const filtro = dono === "eu" ? usuarioId : dono && UUID.test(dono) ? dono : null;
  const agora = new Date();

  const [usuario, fuso, atividades, pessoas] = await Promise.all([exigirUsuario(), fusoDaEmpresa(), listarAtividades({ responsavelId: filtro }), listarPessoas()]);
  const grupos = agrupar(atividades, agora, fuso);

  return <ListaDeAtividades grupos={grupos} pessoas={pessoas} fuso={fuso} usuarioId={usuario.id} filtroDono={filtro ? (dono as string) : "todos"} agoraIso={agora.toISOString()} />;
}
