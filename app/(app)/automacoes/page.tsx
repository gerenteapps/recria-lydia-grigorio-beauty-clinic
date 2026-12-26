import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { BannerDeModo } from "@/components/automacoes/BannerDeModo";
import { ListaDeAutomacoes } from "@/components/automacoes/ListaDeAutomacoes";
import { quandoEFaca } from "@/lib/automacoes/frase";
import { exigirUsuario } from "@/lib/auth/sessao";
import { lerControleDaTela, listarAutomacoes, nomesDasOpcoes, opcoesDoEditor } from "@/modulos/automacoes/dal";
import { PERMISSOES_AUTOMACOES } from "@/modulos/automacoes/manifest";
import { MODELOS } from "@/modulos/automacoes/modelos";
import { pode } from "@/modulos/registro";
import { CabecalhoDasAutomacoes } from "@/components/automacoes/CabecalhoDasAutomacoes";

export const metadata: Metadata = { title: "Automações" };

// /automacoes · banner do modo (simulação ⇄ real), cartões "Quando X → Faça Y" e modelos prontos.
export default async function PaginaDasAutomacoes() {
  const [usuario, automacoes, controle, opcoes] = await Promise.all([exigirUsuario(), listarAutomacoes(), lerControleDaTela(), opcoesDoEditor()]);
  const podeEditar = pode(usuario, PERMISSOES_AUTOMACOES.escrever);
  const nomes = nomesDasOpcoes(opcoes);
  const cartoes = automacoes.map((a) => ({ ...a, ...quandoEFaca(a.definicao, nomes) }));

  return (
    <div className="flex flex-col">
      <CabecalhoDasAutomacoes
        titulo="Regras que trabalham por você"
        descricao="Quando algo acontece, o sistema age: avisa, cria tarefa, move de etapa."
        acao={
          podeEditar ? (
            <Link href="/automacoes/nova" className={buttonVariants({ className: "self-start sm:self-auto" })}>
              <Plus aria-hidden /> Nova automação
            </Link>
          ) : undefined
        }
      />
      <BannerDeModo controle={controle} podeMudar={pode(usuario, PERMISSOES_AUTOMACOES.modo)} />
      <ListaDeAutomacoes automacoes={cartoes} modelos={MODELOS} podeEditar={podeEditar} />
    </div>
  );
}
