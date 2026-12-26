import "@/modulos/assinaturas";
import { exigirModulo } from "@/modulos/registro";

// Módulo desligado no recria.config.json → 404 (e o item some do menu pelo registro).
// O import acima registra o manifesto mesmo antes de modulos/todos.ts ligar a linha dele.
// As abas do módulo ficam no Cabeçalho de cada tela (CabecalhoDaPagina), abaixo do título.
export default async function LayoutDasAssinaturas({ children }: { children: React.ReactNode }) {
  await exigirModulo("assinaturas");
  return <div className="flex flex-col gap-4">{children}</div>;
}
