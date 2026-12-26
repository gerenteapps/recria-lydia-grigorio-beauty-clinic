import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { notFound, redirect } from "next/navigation";
import { History } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Editor } from "@/components/automacoes/Editor";
import { exigirUsuario } from "@/lib/auth/sessao";
import { automacaoPorId, opcoesDoEditor } from "@/modulos/automacoes/dal";
import { PERMISSOES_AUTOMACOES } from "@/modulos/automacoes/manifest";
import { pode } from "@/modulos/registro";
import { CabecalhoDasAutomacoes } from "@/components/automacoes/CabecalhoDasAutomacoes";

export const metadata: Metadata = { title: "Editar automação" };

// /automacoes/[id] · o mesmo editor, com a automação salva (salvar de novo cria uma versão).
export default async function EditarAutomacao({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirUsuario();
  const { id } = await params;
  if (!pode(usuario, PERMISSOES_AUTOMACOES.escrever)) redirect(`/automacoes/${id}/historico`);
  const [automacao, opcoes] = await Promise.all([automacaoPorId(id), opcoesDoEditor()]);
  if (!automacao) notFound();

  return (
    <div className="flex flex-col">
      <CabecalhoDasAutomacoes
        titulo={automacao.nome}
        descricao={`Versão ${automacao.versao}. Salvar uma mudança cria a versão seguinte; quem já estava no meio segue na versão em que começou.`}
        acao={
          <Link href={`/automacoes/${automacao.id}/historico`} className={buttonVariants({ variant: "outline", className: "self-start sm:self-auto" })}>
            <History aria-hidden /> Histórico
          </Link>
        }
      />
      <Editor inicial={automacao} opcoes={opcoes} />
    </div>
  );
}
