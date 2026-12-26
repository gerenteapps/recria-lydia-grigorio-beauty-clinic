import type { ModuloDoTemplate } from "@/modulos/tipos";

// Manifesto do módulo Automações (formato de packages/contratos/src/manifesto.ts, cópia em
// lib/recria/tipos.ts). O shell monta o menu e as permissões a partir dele; a
// 0007_tarefas_cron agenda o que está em `tarefas`. `kpis` entra no index.ts (opcional).

export const PERMISSOES_AUTOMACOES = {
  ler: "automacoes.automacao.ler",
  /** Criar, editar, ativar, pausar, apagar e testar: só admin (age em nome da empresa). */
  escrever: "automacoes.automacao.escrever",
  /** Modo simulação ⇄ real: só admin (o banco confere de novo com fn_eh_admin). */
  modo: "automacoes.modo.mudar",
} as const;

export const manifestoAutomacoes: ModuloDoTemplate = {
  id: "automacoes",
  nome: "Automações",
  descricao: "Quando algo acontece, o sistema age: avisa, cria tarefa, move de etapa.",
  icone: "workflow",
  rota_base: "/automacoes",
  ordem: 40,
  itens_de_menu: [
    { rotulo: "Automações", href: "/automacoes", icone: "workflow" },
    { rotulo: "Histórico", href: "/automacoes/historico", icone: "history" },
  ],
  permissoes: {
    [PERMISSOES_AUTOMACOES.ler]: ["admin", "membro"],
    [PERMISSOES_AUTOMACOES.escrever]: ["admin"],
    [PERMISSOES_AUTOMACOES.modo]: ["admin"],
  },
  depende_de: ["crm"],
  migrations: ["0005_automacoes.sql", "0007_tarefas_cron.sql"],
  tarefas: [
    {
      rota: "/api/tarefas/automacoes",
      cron: "* * * * *",
      descricao:
        "Executor das automações: pega os eventos da fila (lead criado, mudou de coluna, responsável, compromisso, parado na coluna) e as execuções vencidas, com orçamento de 45 s. O pg_cron (recria-automacoes) só chama quando há trabalho; os after() do CRM e da Agenda chamam na hora.",
    },
  ],
};
