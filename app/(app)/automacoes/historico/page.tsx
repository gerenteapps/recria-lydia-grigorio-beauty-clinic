import type { Metadata } from "next";
import { Historico } from "@/components/automacoes/Historico";
import { exigirUsuario } from "@/lib/auth/sessao";
import { historico } from "@/modulos/automacoes/dal";
import { CabecalhoDasAutomacoes } from "@/components/automacoes/CabecalhoDasAutomacoes";

export const metadata: Metadata = { title: "Histórico das automações" };

// /automacoes/historico · as últimas execuções de todas as automações.
export default async function HistoricoDasAutomacoes() {
  await exigirUsuario();
  const execucoes = await historico({ limite: 100 });
  return (
    <div className="flex flex-col">
      <CabecalhoDasAutomacoes titulo="Histórico" descricao="As últimas execuções de todas as automações. No modo simulação, cada passo mostra o que seria feito." />
      <Historico execucoes={execucoes} mostrarAutomacao />
    </div>
  );
}
