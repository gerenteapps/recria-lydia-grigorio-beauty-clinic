// Seis modelos prontos para a galeria de "Nova automação". Usam a coluna pelo NOME
// ({ tipo: "nome" }) para funcionar em qualquer funil sem saber os ids; o que depende
// de escolha (coluna de "parado", destino de "mover") fica vazio e o editor pede.

import { definicaoVazia } from "@/lib/automacoes/definicao";
import type { Definicao } from "@/lib/automacoes/tipos";

export interface ModeloDeAutomacao {
  id: string;
  nome: string;
  descricao: string;
  icone: string;
  definicao: Definicao;
}

const base = (parcial: Partial<Definicao>): Definicao => ({ ...definicaoVazia(), ...parcial });

export const MODELOS: ModeloDeAutomacao[] = [
  {
    id: "proposta-ligar",
    nome: "Proposta enviada: ligar no dia seguinte",
    descricao: "Quando um lead entrar em Proposta, espera 1 dia e cria a tarefa de ligar para o responsável.",
    icone: "phone",
    definicao: base({
      gatilho: { tipo: "lead_mudou_coluna", funil_id: null, de: { tipo: "qualquer" }, para: { tipo: "nome", nome: "Proposta" } },
      passos: [
        { id: "m1", tipo: "esperar", quantidade: 1, unidade: "dias", guarda: "ainda_na_coluna" },
        { id: "m2", tipo: "criar_tarefa", titulo: "Ligar para {{lead.nome}} sobre a proposta", descricao: "Telefone: {{lead.telefone}}", para: { tipo: "responsavel_do_lead" }, prazo: { quantidade: 1, unidade: "dias" }, se_falhar: "parar" },
      ],
    }),
  },
  {
    id: "lead-novo-avisar",
    nome: "Lead novo: avisar o responsável",
    descricao: "Quando um lead novo chegar, avisa o responsável no sino com o nome e a origem.",
    icone: "bell",
    definicao: base({
      gatilho: { tipo: "lead_criado", funis: [], origens: [] },
      passos: [{ id: "m1", tipo: "avisar_no_sino", para: [{ tipo: "responsavel_do_lead" }], titulo: "Lead novo: {{lead.nome}}", texto: "Chegou pela origem {{lead.origem}}.", se_falhar: "continuar" }],
    }),
  },
  {
    id: "parado-retomar",
    nome: "Lead parado há 3 dias: retomar contato",
    descricao: "Quando um lead ficar 3 dias parado na mesma coluna, cria a tarefa de retomar o contato.",
    icone: "clock",
    definicao: base({
      gatilho: { tipo: "parado_na_coluna", funil_id: null, etapas: [], quantidade: 3, unidade: "dias" },
      passos: [{ id: "m1", tipo: "criar_tarefa", titulo: "Retomar contato com {{lead.nome}}", descricao: "Parado há {{gatilho.tempo_parado}} em {{etapa.nome}}.", para: { tipo: "responsavel_do_lead" }, prazo: { quantidade: 1, unidade: "dias" }, se_falhar: "parar" }],
    }),
  },
  {
    id: "compromisso-realizado",
    nome: "Compromisso realizado: mandar a proposta",
    descricao: "Quando um compromisso for marcado como realizado, cria a tarefa de mandar a proposta em até 1 dia.",
    icone: "calendar-check",
    definicao: base({
      gatilho: { tipo: "agendamento", eventos: ["realizado"] },
      passos: [{ id: "m1", tipo: "criar_tarefa", titulo: "Mandar a proposta para {{lead.nome}}", descricao: "Compromisso: {{agendamento.titulo}} em {{agendamento.data}}.", para: { tipo: "responsavel_do_lead" }, prazo: { quantidade: 1, unidade: "dias" }, se_falhar: "parar" }],
    }),
  },
  {
    id: "faltou-remarcar",
    nome: "Faltou ao compromisso: remarcar",
    descricao: "Quando o lead faltar, cria a tarefa de remarcar em 2 horas e avisa o responsável no sino.",
    icone: "rotate-ccw",
    definicao: base({
      gatilho: { tipo: "agendamento", eventos: ["faltou"] },
      passos: [
        { id: "m1", tipo: "criar_tarefa", titulo: "Remarcar com {{lead.nome}}", descricao: "Faltou em {{agendamento.data}} às {{agendamento.hora}}.", para: { tipo: "responsavel_do_lead" }, prazo: { quantidade: 2, unidade: "horas" }, se_falhar: "continuar" },
        { id: "m2", tipo: "avisar_no_sino", para: [{ tipo: "responsavel_do_lead" }], titulo: "{{lead.nome}} faltou", texto: "Uma tarefa de remarcar foi criada para você.", se_falhar: "continuar" },
      ],
    }),
  },
  {
    id: "ganho-avisar",
    nome: "Venda fechada: avisar quem criou",
    descricao: "Quando um lead entrar em Ganho, avisa no sino quem criou a automação.",
    icone: "trending-up",
    definicao: base({
      gatilho: { tipo: "lead_mudou_coluna", funil_id: null, de: { tipo: "qualquer" }, para: { tipo: "nome", nome: "Ganho" } },
      passos: [{ id: "m1", tipo: "avisar_no_sino", para: [{ tipo: "dono" }], titulo: "Venda fechada: {{lead.nome}}", texto: "Valor estimado {{lead.valor_estimado}}, responsável {{responsavel.nome}}.", se_falhar: "continuar" }],
    }),
  },
];

export function modeloPorId(id: string | null | undefined): ModeloDeAutomacao | null {
  return MODELOS.find((m) => m.id === id) ?? null;
}
