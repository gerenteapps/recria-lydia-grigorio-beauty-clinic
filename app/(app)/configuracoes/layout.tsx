// Configurações: sempre no menu. As abas (Geral, Aparência, Pagamentos e conexões, Dados, Minha
// conta) ficam no Cabeçalho de cada tela; membro vê Geral e Minha conta, admin vê tudo. A equipe
// (usuários, convites, permissões) mora em Administração.
export default function LayoutDeConfiguracoes({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
