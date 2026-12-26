import type { ModuloDoTemplate } from "@/modulos/tipos";
import type { Papel } from "@/lib/recria/tipos";

// O catálogo de permissões que a Administração mostra na matriz: as declaradas nos manifestos dos
// módulos ligados, com o padrão por papel. Uma linha em `permissao_usuario` muda o padrão de uma
// pessoa: `concedida = true` libera o que o papel não tem; `false` tira o que o papel tem. O banco
// confere de novo (`fn_pode`) só o que concede algo a mais; tirar um padrão vale na aplicação (`pode()`).

export interface PermissaoDoCatalogo {
  permissao: string;
  modulo: string;
  moduloNome: string;
  rotulo: string;
  /** O que o papel membro tem por padrão. */
  padraoDoMembro: boolean;
}

/** "crm.lead.apagar" → "Apagar leads"; "agenda.regra.escrever" → "Editar regras". */
const ROTULOS: Record<string, string> = {
  "crm.lead.ler": "Ver leads",
  "crm.lead.escrever": "Criar e editar leads",
  "crm.lead.apagar": "Apagar leads",
  "crm.funil.gerenciar": "Gerenciar funis e etapas",
  "agenda.compromisso.ler": "Ver a agenda",
  "agenda.compromisso.escrever": "Marcar compromissos",
  "agenda.compromisso.forcar": "Marcar fora da regra",
  "agenda.regra.escrever": "Editar as regras da agenda",
  "atividades.atividade.ler": "Ver atividades",
  "atividades.atividade.escrever": "Criar e concluir atividades",
  "automacoes.automacao.ler": "Ver automações",
  "automacoes.automacao.escrever": "Criar e editar automações",
  "automacoes.modo.mudar": "Ligar o modo real",
  "assinaturas.ler": "Ver assinaturas",
  "assinaturas.plano.escrever": "Criar e editar planos",
  "assinaturas.cliente.escrever": "Cadastrar clientes",
  "assinaturas.assinatura.escrever": "Criar assinaturas",
  "assinaturas.assinatura.cancelar": "Cancelar assinaturas",
};

export function rotuloDaPermissao(permissao: string): string {
  if (ROTULOS[permissao]) return ROTULOS[permissao];
  const partes = permissao.split(".");
  return partes.slice(1).join(" ").replace(/_/g, " ");
}

/** As permissões dos módulos ligados, na ordem do menu. */
export function catalogoDePermissoes(modulos: readonly Pick<ModuloDoTemplate, "id" | "nome" | "permissoes">[]): PermissaoDoCatalogo[] {
  const lista: PermissaoDoCatalogo[] = [];
  for (const m of modulos) {
    for (const [permissao, papeis] of Object.entries(m.permissoes)) {
      lista.push({ permissao, modulo: m.id, moduloNome: m.nome, rotulo: rotuloDaPermissao(permissao), padraoDoMembro: (papeis as Papel[]).includes("membro") });
    }
  }
  return lista;
}

export interface LinhaDePermissao {
  usuario_id: string;
  permissao: string;
  concedida: boolean;
}

/** O que vale para uma pessoa (membro): o padrão do papel, trocado pelas linhas dela. */
export function permissoesEfetivas(catalogo: readonly PermissaoDoCatalogo[], linhas: readonly LinhaDePermissao[], usuarioId: string): Record<string, boolean> {
  const efetivas: Record<string, boolean> = {};
  for (const p of catalogo) efetivas[p.permissao] = p.padraoDoMembro;
  for (const l of linhas) if (l.usuario_id === usuarioId && l.permissao in efetivas) efetivas[l.permissao] = l.concedida;
  return efetivas;
}

/** Só as diferenças do padrão viram linha no banco: devolve `null` quando a escolha é igual ao padrão (apagar a linha). */
export function linhaParaGravar(catalogo: readonly PermissaoDoCatalogo[], permissao: string, concedida: boolean): boolean | null {
  const padrao = catalogo.find((p) => p.permissao === permissao)?.padraoDoMembro;
  if (padrao === undefined) return null;
  return padrao === concedida ? null : concedida;
}
