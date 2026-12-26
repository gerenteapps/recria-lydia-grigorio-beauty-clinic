import { exigirModulo } from "@/modulos/registro";

// CRM: o módulo é a base (sempre ligado no config); se alguém o tirar, a rota vira 404. As abas
// (Funil · Leads · Funis e etapas) ficam no Cabeçalho de cada tela, abaixo do título.
export default async function LayoutDoCrm({ children }: { children: React.ReactNode }) {
  exigirModulo("crm");
  return <>{children}</>;
}
