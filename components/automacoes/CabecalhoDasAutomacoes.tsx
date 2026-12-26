import { Cabecalho } from "@/components/layout/Cabecalho";
import { SubNav } from "@/components/layout/SubNav";

// Título + abas do módulo (Automações · Histórico), igual nas telas de /automacoes, no padrão do
// workspace: "• Automações", título, frase, a ação e as abas logo abaixo.
export function CabecalhoDasAutomacoes({ titulo, descricao, acao }: { titulo: string; descricao?: string; acao?: React.ReactNode }) {
  return (
    <Cabecalho
      modulo="Automações"
      titulo={titulo}
      subtitulo={descricao}
      acoes={acao}
      abas={
        <SubNav
          rotulo="Seções de Automações"
          itens={[
            { href: "/automacoes", rotulo: "Automações" },
            { href: "/automacoes/historico", rotulo: "Histórico" },
          ]}
        />
      }
    />
  );
}
