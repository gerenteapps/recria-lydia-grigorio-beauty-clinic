// Tipos da Agenda compartilhados entre servidor (modulos/agenda/dal.ts) e tela
// (components/agenda/*). Puro: sem "server-only", para os componentes de cliente
// importarem.
import type { RegraAgenda } from "./regras";

export const STATUS_COMPROMISSO = ["agendado", "confirmado", "realizado", "faltou", "cancelado"] as const;
export type StatusCompromisso = (typeof STATUS_COMPROMISSO)[number];

export const ROTULO_DO_STATUS: Record<StatusCompromisso, string> = {
  agendado: "Agendado",
  confirmado: "Confirmado",
  realizado: "Realizado",
  faltou: "Faltou",
  cancelado: "Cancelado",
};

export interface LeadResumo {
  id: string;
  nome: string;
  telefone: string | null;
}

export interface Pessoa {
  id: string;
  nome: string;
  papel: "admin" | "membro";
  ativo: boolean;
}

export interface Compromisso {
  id: string;
  empresa_id: string;
  lead_id: string | null;
  titulo: string;
  /** ISO (UTC). */
  inicio_em: string;
  fim_em: string;
  status: StatusCompromisso;
  /** Nulo = empresa inteira (bloqueia a agenda de todos). */
  responsavel_id: string | null;
  observacoes: string | null;
  lembrete_enviado_em: string | null;
  forcado: boolean;
  criado_por: string | null;
  criado_em: string;
  atualizado_em: string;
  lead: LeadResumo | null;
  responsavel: { id: string; nome: string } | null;
}

export interface RegraAgendaLinha extends RegraAgenda {
  id: string;
  empresa_id: string;
  responsavel_id: string | null;
  responsavel: { id: string; nome: string } | null;
}
