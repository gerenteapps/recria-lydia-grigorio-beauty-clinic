import { Cabecalho, type Contador } from "@/components/layout/Cabecalho";
import { AbasDeAssinaturas } from "./AbasDeAssinaturas";

// Cabeçalho das telas do módulo no padrão do workspace: "• Assinaturas", título, uma frase, a ação
// principal, os contadores (opcionais) e as abas Assinaturas · Planos · Clientes · Cobranças.
export function CabecalhoDaPagina({ titulo, texto, acao, contadores }: { titulo: string; texto?: string; acao?: React.ReactNode; contadores?: Contador[] }) {
  return <Cabecalho modulo="Assinaturas" titulo={titulo} subtitulo={texto} acoes={acao} contadores={contadores} abas={<AbasDeAssinaturas />} className="mb-0" />;
}
