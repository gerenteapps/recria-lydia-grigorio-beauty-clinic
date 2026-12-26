// Tipos do módulo Automações que a tela (componentes de cliente) e o servidor dividem.
// Sem "server-only": só formas de dados.

import type { Definicao, StatusDaAutomacao, StatusDaExecucao, StatusDoPasso, MotivoDoDescarte, Controle } from "@/lib/automacoes/tipos";

export type Resultado<T = null> = { ok: true; dados: T } | { ok: false; erro: string };

/** O que os seletores do editor oferecem (funis com as colunas, equipe, origens já usadas). */
export interface OpcoesDoEditor {
  funis: { id: string; nome: string; etapas: { id: string; nome: string; tipo: string }[] }[];
  usuarios: { id: string; nome: string; ativo: boolean }[];
  origens: string[];
}

export interface AutomacaoDaLista {
  id: string;
  nome: string;
  descricao: string | null;
  status: StatusDaAutomacao;
  status_motivo: string | null;
  versao: number;
  definicao: Definicao;
  atualizado_em: string;
  /** Últimos 7 dias. */
  execucoes: number;
  simuladas: number;
  falhas: number;
  ultima_em: string | null;
}

export interface AutomacaoParaEditar {
  id: string;
  nome: string;
  descricao: string | null;
  status: StatusDaAutomacao;
  versao: number;
  definicao: Definicao;
}

export interface PassoDoHistorico {
  indice: number;
  tipo: string;
  tentativa: number;
  status: StatusDoPasso;
  erro: string | null;
  resultado: Record<string, unknown> | null;
  terminado_em: string | null;
}

export interface ExecucaoDoHistorico {
  id: string;
  automacao_id: string;
  automacao_nome: string;
  lead_id: string;
  lead_nome: string;
  status: StatusDaExecucao;
  motivo: string | null;
  alerta: boolean;
  versao: number;
  passo_atual: number;
  proximo_em: string | null;
  iniciada_em: string;
  terminada_em: string | null;
  passos: PassoDoHistorico[];
}

export interface DescarteDoHistorico {
  id: string;
  automacao_id: string;
  lead_id: string;
  lead_nome: string;
  motivo: MotivoDoDescarte;
  detalhe: Record<string, unknown> | null;
  criado_em: string;
}

export interface LeadParaTeste {
  id: string;
  nome: string;
  etapa: string | null;
}

export type ControleDaTela = Controle & { vivo: boolean };
