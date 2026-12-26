import type { ManifestoDoModulo } from "@/lib/recria/tipos";

// Manifesto do módulo Agenda, no formato de packages/contratos/src/manifesto.ts
// (cópia em lib/recria/tipos.ts). O shell monta o menu e as permissões a partir dele;
// a 0007_tarefas_cron (frente 10) agenda o que está em `tarefas`.

export const PERMISSOES_AGENDA = {
  ler: "agenda.compromisso.ler",
  escrever: "agenda.compromisso.escrever",
  /** Marcar mesmo com conflito ou fora da regra: só admin (o banco confere de novo). */
  forcar: "agenda.compromisso.forcar",
  regras: "agenda.regra.escrever",
} as const;

export const manifestoAgenda: ManifestoDoModulo = {
  id: "agenda",
  nome: "Agenda",
  descricao: "Compromissos, lembretes e horários sem conflito.",
  icone: "calendar-days",
  rota_base: "/agenda",
  ordem: 20,
  itens_de_menu: [
    { rotulo: "Agenda", href: "/agenda", icone: "calendar-days" },
    { rotulo: "Regras", href: "/agenda/regras", icone: "clock", papeis: ["admin"] },
  ],
  permissoes: {
    [PERMISSOES_AGENDA.ler]: ["admin", "membro"],
    [PERMISSOES_AGENDA.escrever]: ["admin", "membro"],
    [PERMISSOES_AGENDA.forcar]: ["admin"],
    [PERMISSOES_AGENDA.regras]: ["admin"],
  },
  depende_de: ["crm"],
  migrations: ["0003_agenda.sql"],
  tarefas: [
    {
      rota: "/api/tarefas/lembretes",
      cron: "*/5 * * * *",
      descricao:
        "Lembretes dos compromissos que começam nos próximos 60 min: cria a notificação em app para o responsável (ou os admins), manda e-mail se houver RESEND_API_KEY e carimba lembrete_enviado_em (uma vez só). Agendado pela 0007_tarefas_cron como recria-lembretes.",
    },
  ],
};
