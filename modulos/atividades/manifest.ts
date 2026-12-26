import type { ManifestoDoModulo } from "@/lib/recria/tipos";

// Manifesto do módulo Atividades (formato de packages/contratos/src/manifesto.ts,
// cópia em lib/recria/tipos.ts). Sem tarefas de máquina: tudo acontece na tela ou pela
// automação (frente 10), que grava direto em `atividade` via criarAtividadeDaAutomacao.

export const PERMISSOES_ATIVIDADES = {
  ler: "atividades.atividade.ler",
  escrever: "atividades.atividade.escrever",
} as const;

export const manifestoAtividades: ManifestoDoModulo = {
  id: "atividades",
  nome: "Atividades",
  descricao: "Tarefas da equipe com prazo, dono e rotina.",
  icone: "list-checks",
  rota_base: "/atividades",
  ordem: 30,
  itens_de_menu: [{ rotulo: "Atividades", href: "/atividades", icone: "list-checks" }],
  permissoes: {
    [PERMISSOES_ATIVIDADES.ler]: ["admin", "membro"],
    [PERMISSOES_ATIVIDADES.escrever]: ["admin", "membro"],
  },
  depende_de: ["crm"],
  migrations: ["0004_atividades.sql"],
};
