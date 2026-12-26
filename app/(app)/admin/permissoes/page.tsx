import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { MatrizDePermissoes, type GrupoDePermissoes } from "@/components/admin/MatrizDePermissoes";
import { AbasDaAdministracao } from "@/components/layout/AbasDoModulo";
import { Cabecalho } from "@/components/layout/Cabecalho";
import { EstadoVazio } from "@/components/layout/EstadoVazio";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { catalogoDePermissoes, permissoesEfetivas, type LinhaDePermissao } from "@/lib/admin/permissoes";
import { exigirAdmin } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { iniciais, plural } from "@/lib/utils/formatos";
import { modulosHabilitados } from "@/modulos/registro";

export const metadata: Metadata = { title: "Permissões" };

type Pessoa = { id: string; nome: string; email: string; papel: "admin" | "membro" };

// Administração › Permissões (admin): escolha um membro à esquerda (?pessoa=) e ligue ou desligue,
// módulo a módulo, o que ele pode fazer além (ou aquém) do padrão do papel. Admin tem tudo e não
// aparece na matriz. Só a diferença do padrão vira linha em permissao_usuario.
export default async function PaginaDePermissoes({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [, sp] = await Promise.all([exigirAdmin(), searchParams]);
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("usuario").select("id, nome, email, papel").eq("ativo", true).order("nome");
  const pessoas = (data ?? []) as Pessoa[];
  const membros = pessoas.filter((p) => p.papel === "membro");
  const admins = pessoas.length - membros.length;
  const pedido = Array.isArray(sp.pessoa) ? sp.pessoa[0] : sp.pessoa;
  const escolhido = membros.find((p) => p.id === pedido) ?? membros[0] ?? null;

  const catalogo = catalogoDePermissoes(modulosHabilitados());
  let grupos: GrupoDePermissoes[] = [];
  if (escolhido) {
    const { data: linhas } = await supabase.from("permissao_usuario").select("usuario_id, permissao, concedida").eq("usuario_id", escolhido.id);
    const efetivas = permissoesEfetivas(catalogo, (linhas ?? []) as LinhaDePermissao[], escolhido.id);
    const porModulo = new Map<string, GrupoDePermissoes>();
    for (const p of catalogo) {
      const grupo = porModulo.get(p.modulo) ?? { modulo: p.modulo, nome: p.moduloNome, permissoes: [] };
      grupo.permissoes.push({ permissao: p.permissao, rotulo: p.rotulo, padraoDoMembro: p.padraoDoMembro, concedida: efetivas[p.permissao] ?? p.padraoDoMembro });
      porModulo.set(p.modulo, grupo);
    }
    grupos = [...porModulo.values()];
  }

  return (
    <div className="space-y-6">
      <Cabecalho modulo="Administração" abas={<AbasDaAdministracao />} titulo="Permissões" subtitulo="O que cada membro pode fazer em cada módulo. Admin tem tudo; aqui você ajusta pessoa por pessoa." />

      {membros.length === 0 ? (
        <EstadoVazio
          icone="key-round"
          titulo="Só admins por aqui"
          texto={`${plural(admins, "pessoa administra", "pessoas administram")} o sistema e já ${admins === 1 ? "tem" : "têm"} todas as permissões. Crie um membro em Usuários para ajustar o que ele pode fazer.`}
          acao={
            <Link href="/admin/usuarios" className="inline-flex min-h-11 items-center font-medium text-primario-texto underline-offset-4 hover:underline">
              Ir para Usuários
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[17rem_1fr]">
          <nav aria-label="Membros" className="respiro-cartao-compacto rounded-cartao border border-borda bg-superficie shadow-cartao">
            <ul className="flex flex-col gap-0.5">
              {membros.map((p) => {
                const ativo = p.id === escolhido?.id;
                return (
                  <li key={p.id}>
                    <Link
                      href={`/admin/permissoes?pessoa=${p.id}`}
                      aria-current={ativo ? "page" : undefined}
                      className={cn(
                        "flex min-h-12 items-center gap-3 rounded-dentro px-2 text-sm text-texto-secundario transition-colors duration-(--dur-cor) hover:bg-superficie-2 hover:text-texto focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-anel-foco",
                        ativo && "bg-destaque-suave font-medium text-texto hover:bg-destaque-suave",
                      )}
                    >
                      <Avatar className="size-8">
                        <AvatarFallback className="bg-primary/15 text-xs font-semibold text-primary-texto">{iniciais(p.nome)}</AvatarFallback>
                      </Avatar>
                      <span className="min-w-0">
                        <span className="block truncate">{p.nome}</span>
                        <span className="block truncate text-xs font-normal text-texto-secundario">{p.email}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 border-t border-borda pt-3 text-xs text-texto-secundario">
              {plural(admins, "admin tem", "admins têm")} todas as permissões e não {admins === 1 ? "aparece" : "aparecem"} aqui.
            </p>
          </nav>

          {escolhido && <MatrizDePermissoes key={escolhido.id} usuarioId={escolhido.id} nome={escolhido.nome} grupos={grupos} />}
        </div>
      )}
    </div>
  );
}
