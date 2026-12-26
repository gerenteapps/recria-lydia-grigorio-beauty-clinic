import { cookies } from "next/headers";
import { empresaAtual, type Usuario } from "@/lib/auth/sessao";
import { lerSino } from "@/lib/notificacoes";
import { lerConfig } from "@/lib/recria/config";
import { BarraDeNavegacao } from "@/components/ui/link";
import { itensVisiveis, modulosHabilitados } from "@/modulos/registro";
import { cn } from "@/lib/utils";
import { BarraInferior } from "./BarraInferior";
import { Marca } from "./Marca";
import { MenuLateral, type ItemDoShell } from "./MenuLateral";
import { MenuUsuario } from "./MenuUsuario";
import { RecolherMenu } from "./RecolherMenu";
import { SeletorDaEmpresa } from "./SeletorDaEmpresa";
import { Selo } from "./Selo";
import { Sino } from "./Sino";
import { Trilha, type RotulosDaTrilha } from "./Trilha";

/** Subpáginas que não estão no menu, para a trilha do topo. */
const SUBPAGINAS: RotulosDaTrilha = {
  "/admin": "Administração",
  "/admin/usuarios": "Usuários",
  "/admin/permissoes": "Permissões",
  "/configuracoes": "Configurações",
  "/configuracoes/aparencia": "Aparência",
  "/configuracoes/pagamentos": "Pagamentos e conexões",
  "/configuracoes/dados": "Dados",
  "/configuracoes/conta": "Minha conta",
  "/agenda/regras": "Regras",
  "/assinaturas/planos": "Planos",
  "/assinaturas/clientes": "Clientes",
  "/assinaturas/cobrancas": "Cobranças",
  "/assinaturas/nova": "Nova assinatura",
  "/automacoes/nova": "Nova automação",
  "/automacoes/historico": "Histórico",
};

// Casca da área logada no desenho do workspace do ecomflow. Desktop (≥ md): lateral branca com a
// marca do sistema, os módulos ligados, a Administração (só admin) e o selo; topo com recolher,
// trilha, sino, empresa e avatar. Celular: topo com a marca, o sino e o avatar, e a barra inferior
// com 5 lugares.
export async function Shell({ usuario, children }: { usuario: Usuario; children: React.ReactNode }) {
  // Senha temporária: casca mínima (marca, avatar com Sair e o conteúdo, que é Minha conta). Sem menu,
  // nada de links nem prefetch de telas que o proxy devolveria para a troca.
  if (usuario.senha_temporaria) {
    return (
      <div className="flex min-h-dvh flex-col bg-superficie">
        <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-2 border-b border-borda bg-superficie/90 px-3 backdrop-blur-md md:px-5">
          <Marca />
          <div className="ml-auto flex items-center">
            <MenuUsuario nome={usuario.nome} email={usuario.email} avatarUrl={usuario.avatar_url} papel={usuario.papel} soSair />
          </div>
        </header>
        <main id="conteudo" tabIndex={-1} className="relative min-w-0 flex-1 px-4 pt-5 pb-14 outline-none md:px-8 md:pt-7">
          <div className="mx-auto w-full max-w-3xl">{children}</div>
        </main>
      </div>
    );
  }
  const config = lerConfig();
  const recolhido = (await cookies()).get("menu_recolhido")?.value === "1";
  const [empresa, sino] = await Promise.all([empresaAtual().catch(() => null), lerSino(usuario.id)]);
  const modulos = modulosHabilitados(config).map<ItemDoShell>((m) => ({
    href: m.rota_base,
    rotulo: m.nome,
    icone: m.icone,
    filhos: itensVisiveis(m, usuario).filter((i) => i.href !== m.rota_base),
  }));
  const inicio: ItemDoShell = { href: "/", rotulo: "Início", icone: "home" };
  // Toda publicação nasce com a Administração (não é módulo escolhível): usuários, permissões e métricas
  const administracao: ItemDoShell = {
    href: "/admin",
    rotulo: "Administração",
    icone: "shield",
    filhos: [
      { href: "/admin/usuarios", rotulo: "Usuários", icone: "users" },
      { href: "/admin/permissoes", rotulo: "Permissões", icone: "key-round" },
    ],
  };
  const configuracoes: ItemDoShell = { href: "/configuracoes", rotulo: "Configurações", icone: "settings" };
  const fixas = usuario.papel === "admin" ? [administracao, configuracoes] : [configuracoes];
  const lateral = [inicio, ...modulos, ...fixas];
  // Celular: Início + 3 módulos; o resto (módulos a mais, Administração e Configurações) vai para "Mais"
  const fixos = [inicio, ...modulos.slice(0, 3)];
  const restantes = [...modulos.slice(3), ...fixas];

  const rotulos: RotulosDaTrilha = { ...SUBPAGINAS };
  for (const m of modulos) {
    rotulos[m.href] = m.rotulo;
    for (const f of m.filhos ?? []) rotulos[f.href] = f.rotulo;
  }
  if (usuario.papel !== "admin") delete rotulos["/admin"];

  return (
    <div className="flex min-h-dvh bg-superficie">
      <BarraDeNavegacao />
      <a
        href="#conteudo"
        className="sr-only rounded-controle bg-superficie text-base font-medium text-texto shadow-flutuante focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-5 focus:py-3.5 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-anel-foco"
      >
        Pular para o conteúdo
      </a>
      <aside
        id="menu-lateral"
        aria-label="Menu lateral"
        className={cn("sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-borda bg-superficie md:flex", recolhido ? "w-16" : "w-60")}
      >
        <div className={cn("flex h-14 shrink-0 items-center", recolhido ? "justify-center px-2" : "px-4")}>
          <Marca soSimbolo={recolhido} />
        </div>
        <div className={cn("flex-1 overflow-y-auto pt-2 pb-4", recolhido ? "px-2" : "px-3")}>
          <MenuLateral itens={lateral} recolhido={recolhido} />
        </div>
        {!recolhido && <Selo className="px-5 pb-5 text-left" />}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-2 border-b border-borda bg-superficie/90 px-3 backdrop-blur-md md:gap-3 md:px-5">
          <RecolherMenu recolhido={recolhido} className="hidden md:inline-flex" />
          <Marca className="md:hidden" />
          <Trilha rotulos={rotulos} className="hidden md:block" />
          <div className="ml-auto flex items-center gap-1 md:gap-2">
            <Sino itens={sino.itens} naoLidas={sino.naoLidas} />
            <SeletorDaEmpresa nome={empresa?.nome || config.nome} ehAdmin={usuario.papel === "admin"} className="hidden md:inline-flex" />
            <MenuUsuario nome={usuario.nome} email={usuario.email} avatarUrl={usuario.avatar_url} papel={usuario.papel} />
          </div>
        </header>
        {/* data-tela-cheia (o card do lead): sem o respiro, sem o limite de largura e sem o selo */}
        <main
          id="conteudo"
          tabIndex={-1}
          className="group/main relative min-w-0 flex-1 scroll-mt-16 px-4 pt-5 pb-28 outline-none has-[[data-tela-cheia]]:p-0 md:px-8 md:pt-7 md:pb-14"
        >
          <div className="mx-auto w-full max-w-6xl has-[[data-tela-cheia]]:max-w-none">{children}</div>
          <Selo className="mt-10 group-has-[[data-tela-cheia]]/main:hidden md:hidden" />
        </main>
      </div>
      <BarraInferior fixos={fixos} restantes={restantes} />
    </div>
  );
}
