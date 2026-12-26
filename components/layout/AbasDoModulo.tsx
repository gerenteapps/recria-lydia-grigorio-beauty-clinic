import { exigirUsuario } from "@/lib/auth/sessao";
import { MANIFESTOS, itensVisiveis } from "@/modulos/registro";
import type { ModuloId } from "@/modulos/tipos";
import { SubNav } from "./SubNav";

// As abas de um módulo (os itens de menu do manifesto que o papel da pessoa vê), para o slot
// `abas` do Cabeçalho: ficam logo abaixo do título, como no workspace do ecomflow.
export async function AbasDoModulo({ modulo }: { modulo: ModuloId }) {
  const manifesto = MANIFESTOS.get(modulo);
  if (!manifesto) return null;
  const usuario = await exigirUsuario();
  const itens = itensVisiveis(manifesto, usuario).map((i) => ({ href: i.href, rotulo: i.rotulo }));
  if (itens.length < 2) return null;
  return <SubNav itens={itens} rotulo={`Seções de ${manifesto.nome}`} />;
}

/** As abas de Configurações: membro vê Geral e Minha conta; admin vê tudo (a equipe mora na Administração). */
export async function AbasDeConfiguracoes() {
  const usuario = await exigirUsuario();
  const admin = usuario.papel === "admin";
  const itens = [
    { href: "/configuracoes", rotulo: "Geral" },
    ...(admin
      ? [
          { href: "/configuracoes/aparencia", rotulo: "Aparência" },
          { href: "/configuracoes/whatsapp", rotulo: "WhatsApp" },
          { href: "/configuracoes/pagamentos", rotulo: "Pagamentos e conexões" },
          { href: "/configuracoes/dados", rotulo: "Dados" },
        ]
      : []),
    { href: "/configuracoes/conta", rotulo: "Minha conta" },
  ];
  return <SubNav itens={itens} raiz="/configuracoes" rotulo="Seções de Configurações" />;
}

/** As abas da Administração (só admin chega aqui: o layout de /admin exige). */
export function AbasDaAdministracao() {
  const itens = [
    { href: "/admin", rotulo: "Visão geral" },
    { href: "/admin/usuarios", rotulo: "Usuários" },
    { href: "/admin/permissoes", rotulo: "Permissões" },
  ];
  return <SubNav itens={itens} raiz="/admin" rotulo="Seções da Administração" />;
}
