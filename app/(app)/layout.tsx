import "@/modulos/todos";
import { Shell } from "@/components/layout/Shell";
import { exigirUsuario } from "@/lib/auth/sessao";

// Área logada: sem sessão vai para /entrar (o proxy já barra; aqui é a segunda trava, que também
// trata conta desativada ou sem cadastro). Tudo abaixo depende de quem está logado: dinâmico.
export const dynamic = "force-dynamic";

export default async function LayoutDaArea({ children }: { children: React.ReactNode }) {
  const usuario = await exigirUsuario();
  return <Shell usuario={usuario}>{children}</Shell>;
}
