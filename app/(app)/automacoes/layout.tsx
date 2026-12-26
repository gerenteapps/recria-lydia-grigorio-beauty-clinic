import { exigirModulo } from "@/modulos/registro";

// Módulo desligado no recria.config.json → 404 (e o item some do menu pelo registro).
export default async function LayoutDasAutomacoes({ children }: { children: React.ReactNode }) {
  await exigirModulo("automacoes");
  return <>{children}</>;
}
