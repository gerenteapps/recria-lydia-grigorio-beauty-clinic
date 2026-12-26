import { exigirAdmin } from "@/lib/auth/sessao";

// Administração: toda publicação nasce com ela (não é módulo escolhível). Só admin entra; membro
// volta ao Início. As abas (Visão geral, Usuários, Permissões) ficam no Cabeçalho de cada tela.
export default async function LayoutDaAdministracao({ children }: { children: React.ReactNode }) {
  await exigirAdmin();
  return <>{children}</>;
}
