import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { notFound } from "next/navigation";
import { Pencil } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Historico } from "@/components/automacoes/Historico";
import { PorQueNaoRodou } from "@/components/automacoes/PorQueNaoRodou";
import { fraseDaAutomacao } from "@/lib/automacoes/frase";
import { exigirUsuario } from "@/lib/auth/sessao";
import { automacaoPorId, descartes, historico, nomesDasOpcoes, opcoesDoEditor } from "@/modulos/automacoes/dal";
import { PERMISSOES_AUTOMACOES } from "@/modulos/automacoes/manifest";
import { pode } from "@/modulos/registro";
import { CabecalhoDasAutomacoes } from "@/components/automacoes/CabecalhoDasAutomacoes";

export const metadata: Metadata = { title: "Histórico da automação" };

// /automacoes/[id]/historico · execuções (com a prévia no modo simulação) e "por que não rodou".
export default async function HistoricoDaAutomacao({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirUsuario();
  const { id } = await params;
  const automacao = await automacaoPorId(id);
  if (!automacao) notFound();
  const [execucoes, barrados, opcoes] = await Promise.all([historico({ automacaoId: id, limite: 100 }), descartes(id), opcoesDoEditor()]);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <CabecalhoDasAutomacoes
          titulo={automacao.nome}
          descricao={fraseDaAutomacao(automacao.definicao, nomesDasOpcoes(opcoes))}
          acao={
            pode(usuario, PERMISSOES_AUTOMACOES.escrever) ? (
              <Link href={`/automacoes/${automacao.id}`} className={buttonVariants({ variant: "outline", className: "self-start sm:self-auto" })}>
                <Pencil aria-hidden /> Editar
              </Link>
            ) : undefined
          }
        />
        <Historico execucoes={execucoes} />
      </div>
      <PorQueNaoRodou descartes={barrados} />
    </div>
  );
}
