import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Editor } from "@/components/automacoes/Editor";
import { definicaoVazia } from "@/lib/automacoes/definicao";
import { exigirUsuario } from "@/lib/auth/sessao";
import { opcoesDoEditor } from "@/modulos/automacoes/dal";
import { PERMISSOES_AUTOMACOES } from "@/modulos/automacoes/manifest";
import { modeloPorId } from "@/modulos/automacoes/modelos";
import { pode } from "@/modulos/registro";
import { CabecalhoDasAutomacoes } from "@/components/automacoes/CabecalhoDasAutomacoes";

export const metadata: Metadata = { title: "Nova automação" };

// /automacoes/nova?modelo=<id> · editor em etapas, começando vazio ou de um modelo pronto.
export default async function NovaAutomacao({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const usuario = await exigirUsuario();
  if (!pode(usuario, PERMISSOES_AUTOMACOES.escrever)) redirect("/automacoes");
  const params = await searchParams;
  const modelo = modeloPorId(Array.isArray(params.modelo) ? params.modelo[0] : params.modelo);
  const opcoes = await opcoesDoEditor();

  return (
    <div className="flex flex-col">
      <CabecalhoDasAutomacoes titulo={modelo ? modelo.nome : "Nova automação"} descricao={modelo?.descricao ?? "Escolha o que dispara, se quiser filtre os leads e diga o que fazer."} />
      <Editor
        key={modelo?.id ?? "vazia"}
        inicial={{ id: null, nome: modelo?.nome ?? "", descricao: modelo?.descricao ?? null, status: "rascunho", versao: null, definicao: structuredClone(modelo?.definicao ?? definicaoVazia()) }}
        opcoes={opcoes}
      />
    </div>
  );
}
