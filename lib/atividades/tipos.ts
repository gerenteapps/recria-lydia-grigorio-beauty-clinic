// Tipos das Atividades compartilhados entre servidor (modulos/atividades/dal.ts) e tela
// (components/atividades/*). Puro: sem "server-only".
import type { AtividadeAgrupavel, StatusAtividade } from "./agrupar";

export type { StatusAtividade };

export const PRAZOS_RAPIDOS = ["hoje", "amanha", "esta_semana", "proxima_semana", "sem_prazo"] as const;
export type PrazoRapido = (typeof PRAZOS_RAPIDOS)[number];

export const ROTULO_DO_PRAZO: Record<PrazoRapido, string> = {
  hoje: "Hoje",
  amanha: "Amanhã",
  esta_semana: "Esta semana",
  proxima_semana: "Próxima semana",
  sem_prazo: "Sem prazo",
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

export interface Atividade extends AtividadeAgrupavel {
  empresa_id: string;
  titulo: string;
  descricao: string | null;
  status: StatusAtividade;
  vence_em: string | null;
  responsavel_id: string | null;
  lead_id: string | null;
  origem: "manual" | "automacao";
  automacao_execucao_id: string | null;
  automacao_passo: number | null;
  concluida_em: string | null;
  concluida_por: string | null;
  criado_por: string | null;
  criado_em: string;
  atualizado_em: string;
  lead: LeadResumo | null;
  responsavel: { id: string; nome: string } | null;
}
