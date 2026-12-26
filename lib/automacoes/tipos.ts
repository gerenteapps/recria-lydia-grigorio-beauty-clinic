// Automações: os tipos da definição (docs/pesquisa/arquitetura.md §3.6 — ESSE é o
// contrato) e as linhas do banco que o motor lê. Puro: vale no servidor e na tela.

export type TipoDeGatilho = "lead_criado" | "lead_mudou_coluna" | "responsavel_mudou" | "agendamento" | "parado_na_coluna";
export type TipoDePasso = "esperar" | "criar_tarefa" | "avisar_no_sino" | "enviar_whatsapp" | "mover_lead" | "trocar_responsavel" | "webhook";
export type UnidadeDeTempo = "minutos" | "horas" | "dias";
export type EventoDeAgendamento = "marcado" | "realizado" | "faltou" | "cancelado";

export type StatusDaAutomacao = "rascunho" | "ativa" | "pausada" | "pausada_pelo_sistema";
export type StatusDaExecucao = "em_andamento" | "esperando" | "concluida" | "falhou" | "cancelada" | "simulada";
export type StatusDoPasso = "executando" | "feito" | "pulado" | "falhou" | "incerto" | "esperando" | "simulado";
export type MotivoDoDescarte = "condicoes" | "intervalo_minimo" | "ja_em_andamento" | "cadeia" | "propria" | "limite_lead" | "limite_regra" | "atrasado";
export type TipoDoEvento = "lead_criado" | "lead_alterado" | "agendamento" | "parado_na_coluna";
export type AtorDoEvento = "usuario" | "automacao" | "sistema";

/** Coluna de origem ou destino: qualquer, as escolhidas (por id) ou pelo nome (em qualquer funil). */
export type AlvoDeEtapa = { tipo: "qualquer" } | { tipo: "etapas"; ids: string[] } | { tipo: "nome"; nome: string };

export type Gatilho =
  | { tipo: "lead_criado"; funis: string[]; origens: string[] }
  | { tipo: "lead_mudou_coluna"; funil_id: string | null; de: AlvoDeEtapa; para: AlvoDeEtapa }
  | { tipo: "responsavel_mudou"; para_usuarios: string[] }
  | { tipo: "agendamento"; eventos: EventoDeAgendamento[] }
  | { tipo: "parado_na_coluna"; funil_id: string | null; etapas: string[]; quantidade: number; unidade: "horas" | "dias" };

export type GatilhoDoTipo<T extends TipoDeGatilho> = Extract<Gatilho, { tipo: T }>;

export type CampoDaCondicao = "origem" | "valor_estimado_centavos" | "etiquetas" | "responsavel_id" | "funil_id" | "status";
export type OperadorDaCondicao = "igual" | "diferente" | "contem" | "maior" | "menor" | "vazio" | "preenchido";

export interface Condicao {
  campo: CampoDaCondicao;
  op: OperadorDaCondicao;
  valor?: string | number;
}

export interface Condicoes {
  op: "and" | "or";
  items: Condicao[];
}

/** Pessoa: o responsável do lead, o dono (quem criou a automação; sem ele, o dono da empresa) ou alguém escolhido. */
export type Destinatario = { tipo: "responsavel_do_lead" } | { tipo: "dono" } | { tipo: "usuario"; id: string };

export interface Tempo {
  quantidade: number;
  unidade: UnidadeDeTempo;
}

export type SeFalhar = "parar" | "continuar";

export type Passo = { id: string } & (
  | { tipo: "esperar"; quantidade: number; unidade: UnidadeDeTempo; guarda: "nenhuma" | "ainda_na_coluna" }
  | { tipo: "criar_tarefa"; titulo: string; descricao: string; para: Destinatario; prazo: Tempo; se_falhar: SeFalhar }
  | { tipo: "avisar_no_sino"; para: Destinatario[]; titulo: string; texto: string; se_falhar: SeFalhar }
  | { tipo: "enviar_whatsapp"; texto: string; se_falhar: SeFalhar }
  | { tipo: "mover_lead"; funil_id: string | null; etapa_id: string; se_falhar: SeFalhar }
  | { tipo: "trocar_responsavel"; para: Destinatario | { tipo: "ninguem" }; se_falhar: SeFalhar }
  | { tipo: "webhook"; url: string; campos: string[]; tentar_de_novo: boolean; se_falhar: SeFalhar }
);

export type PassoDoTipo<T extends TipoDePasso> = Extract<Passo, { tipo: T }>;

export interface Opcoes {
  intervalo_minimo_min: number;
  limite_por_hora: number;
  se_ja_estiver: "ignorar" | "recomecar";
}

export interface Definicao {
  v: 1;
  gatilho: Gatilho | null;
  condicoes: Condicoes;
  passos: Passo[];
  opcoes: Opcoes;
}

/** Problema apontado pela validação: `caminho` como "gatilho.para", "passos.2.titulo", "nome". */
export interface Problema {
  caminho: string;
  mensagem: string;
  nivel: "erro" | "aviso";
}

// ─── linhas do banco (como o motor as lê) ────────────────────────────────────

export interface Lead {
  id: string;
  empresa_id: string;
  nome: string;
  telefone: string | null;
  email: string | null;
  funil_id: string | null;
  etapa_id: string | null;
  responsavel_id: string | null;
  origem: string | null;
  status: string;
  valor_estimado_centavos: number | null;
  etiquetas: string[] | null;
  etapa_desde: string | null;
  criado_em: string | null;
}

export interface Etapa {
  id: string;
  funil_id: string;
  nome: string;
  posicao: number;
  tipo: "normal" | "ganho" | "perdido";
}

export interface Funil {
  id: string;
  nome: string;
}

export interface Pessoa {
  id: string;
  nome: string;
  email: string | null;
  papel: "admin" | "membro";
  ativo: boolean;
}

export interface Empresa {
  id: string;
  nome: string;
  dono_id: string | null;
}

export interface AutomacaoLinha {
  id: string;
  empresa_id: string;
  nome: string;
  descricao: string | null;
  status: StatusDaAutomacao;
  status_motivo: string | null;
  versao: number;
  criado_por: string | null;
  gatilho_tipo: TipoDeGatilho | null;
  definicao: unknown;
  ativada_em: string | null;
  criado_em: string;
  atualizado_em: string;
  excluida_em: string | null;
}

export interface EventoDaFila {
  id: number;
  empresa_id: string;
  lead_id: string;
  tipo: TipoDoEvento;
  automacao_id: string | null;
  dados: Record<string, unknown>;
  ator: AtorDoEvento;
  ator_usuario_id: string | null;
  origem_automacao_id: string | null;
  origem_execucao_id: string | null;
  profundidade: number;
  ocorrido_em: string;
  status: "pendente" | "processando" | "processado" | "ignorado" | "erro";
  tentativas: number;
  disponivel_em: string;
  locked_until: string | null;
}

/** O que a execução guarda do evento (variáveis, guarda da espera e histórico). */
export interface ResumoDoEvento {
  id: number | null;
  tipo: TipoDoEvento;
  ator: AtorDoEvento | null;
  ator_usuario_id: string | null;
  ocorrido_em: string | null;
  profundidade: number;
  origem_automacao_id: string | null;
  dados: Record<string, unknown>;
}

export interface EtapaNoGatilho {
  funil_id: string | null;
  etapa_id: string | null;
  etapa_nome: string | null;
  etapa_desde: string | null;
}

export interface ContextoDaExecucao {
  evento?: ResumoDoEvento;
  etapa_no_gatilho?: EtapaNoGatilho;
  simulada?: boolean;
}

export interface Execucao {
  id: string;
  empresa_id: string;
  automacao_id: string;
  versao: number;
  lead_id: string;
  evento_id: number | null;
  profundidade: number;
  status: StatusDaExecucao;
  passo_atual: number;
  proximo_em: string;
  locked_until: string | null;
  tentativa_passo: number;
  contexto: ContextoDaExecucao;
  motivo: string | null;
  alerta: boolean;
  iniciada_em: string;
  atualizada_em: string;
  terminada_em: string | null;
}

export interface PassoLog {
  id: number;
  execucao_id: string;
  indice: number;
  tipo: string;
  tentativa: number;
  status: StatusDoPasso;
  resultado: Record<string, unknown> | null;
  erro_codigo: string | null;
  erro: string | null;
  erro_detalhe: string | null;
  iniciado_em: string;
  terminado_em: string | null;
}

export interface Descarte {
  id: string;
  automacao_id: string;
  lead_id: string;
  evento_id: number | null;
  motivo: MotivoDoDescarte;
  detalhe: Record<string, unknown> | null;
  criado_em: string;
}

export interface Controle {
  modo: "simulacao" | "real";
  captura_ligada: boolean;
  motor_visto_em: string | null;
}
