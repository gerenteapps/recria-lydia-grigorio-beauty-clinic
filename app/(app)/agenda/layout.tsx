import { exigirModulo } from "@/modulos/registro";

// Módulo desligado no recria.config.json → 404 (e o item some do menu pelo registro).
// Conferido aqui, uma vez, não em cada página.
export default async function LayoutDaAgenda({ children }: { children: React.ReactNode }) {
  await exigirModulo("agenda");
  return <>{children}</>;
}
