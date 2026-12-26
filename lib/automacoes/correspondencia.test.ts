import { describe, expect, it } from "vitest";
import { etapaNoGatilho, gatilhoBate, guardaDaEspera, normalizarRotulo, tiposDoEvento } from "./correspondencia";
import { definicaoVazia } from "./definicao";
import type { Definicao, Etapa, EventoDaFila, Gatilho, Lead } from "./tipos";

const FUNIL = "f0000000-0000-4000-8000-000000000001";
const NOVO = "e0000000-0000-4000-8000-000000000001";
const CONTATO = "e0000000-0000-4000-8000-000000000002";
const PROPOSTA = "e0000000-0000-4000-8000-000000000003";
const AUTO = "a0000000-0000-4000-8000-000000000001";
const ANA = "u0000000-0000-4000-8000-000000000001";

const etapas = new Map<string, Etapa>([
  [NOVO, { id: NOVO, funil_id: FUNIL, nome: "Novo", posicao: 0, tipo: "normal" }],
  [CONTATO, { id: CONTATO, funil_id: FUNIL, nome: "Contato", posicao: 1, tipo: "normal" }],
  [PROPOSTA, { id: PROPOSTA, funil_id: FUNIL, nome: "Proposta", posicao: 2, tipo: "normal" }],
]);

const def = (gatilho: Gatilho | null): Definicao => ({ ...definicaoVazia(), gatilho });

function evento(extra: Partial<EventoDaFila>): EventoDaFila {
  return {
    id: 1,
    empresa_id: "emp",
    lead_id: "lead",
    tipo: "lead_alterado",
    automacao_id: null,
    dados: {},
    ator: "usuario",
    ator_usuario_id: ANA,
    origem_automacao_id: null,
    origem_execucao_id: null,
    profundidade: 0,
    ocorrido_em: "2026-12-05T12:00:00.000Z",
    status: "processando",
    tentativas: 1,
    disponivel_em: "2026-12-05T12:00:00.000Z",
    locked_until: null,
    ...extra,
  };
}

const mudouColuna = (de: string, para: string) =>
  evento({ dados: { mudou: ["coluna"], etapa: { de_id: de, para_id: para, de_nome: etapas.get(de)?.nome, para_nome: etapas.get(para)?.nome }, funil: { de: FUNIL, para: FUNIL } } });

describe("tiposDoEvento", () => {
  it("lead_alterado vira lead_mudou_coluna e/ou responsavel_mudou conforme dados.mudou", () => {
    expect(tiposDoEvento(evento({ dados: { mudou: ["coluna"] } }))).toEqual(["lead_mudou_coluna"]);
    expect(tiposDoEvento(evento({ dados: { mudou: ["coluna", "responsavel"] } }))).toEqual(["lead_mudou_coluna", "responsavel_mudou"]);
    expect(tiposDoEvento(evento({ dados: { mudou: ["funil"] } }))).toEqual(["lead_mudou_coluna"]);
    expect(tiposDoEvento(evento({ tipo: "lead_criado" }))).toEqual(["lead_criado"]);
    expect(tiposDoEvento(evento({ tipo: "agendamento" }))).toEqual(["agendamento"]);
    expect(tiposDoEvento(evento({ tipo: "parado_na_coluna", automacao_id: AUTO }))).toEqual(["parado_na_coluna"]);
    expect(tiposDoEvento(null)).toEqual([]);
  });
});

describe("gatilhoBate: lead_mudou_coluna", () => {
  it("entrou na coluna escolhida (por id)", () => {
    const d = def({ tipo: "lead_mudou_coluna", funil_id: FUNIL, de: { tipo: "qualquer" }, para: { tipo: "etapas", ids: [PROPOSTA] } });
    expect(gatilhoBate(d, mudouColuna(CONTATO, PROPOSTA), { etapas }).bate).toBe(true);
    expect(gatilhoBate(d, mudouColuna(NOVO, CONTATO), { etapas })).toEqual({ bate: false, motivo: "O lead não entrou na coluna escolhida." });
  });
  it("saiu da coluna escolhida, pelo nome (qualquer funil) e com acento/caixa diferentes", () => {
    const d = def({ tipo: "lead_mudou_coluna", funil_id: null, de: { tipo: "nome", nome: "PROPOSTA" }, para: { tipo: "qualquer" } });
    expect(gatilhoBate(d, mudouColuna(PROPOSTA, CONTATO), { etapas }).bate).toBe(true);
    expect(gatilhoBate(d, mudouColuna(NOVO, CONTATO), { etapas }).motivo).toBe("O lead não saiu da coluna escolhida.");
    expect(normalizarRotulo("  Negociação Avançada! ")).toBe("negociacao avancada");
  });
  it("coluna recriada com o mesmo nome no mesmo funil ainda bate; mudança só de responsável não é mudança de coluna", () => {
    const d = def({ tipo: "lead_mudou_coluna", funil_id: FUNIL, de: { tipo: "qualquer" }, para: { tipo: "etapas", ids: [PROPOSTA] } });
    const novaProposta = evento({ dados: { mudou: ["coluna"], etapa: { de_id: CONTATO, para_id: "e0000000-0000-4000-8000-000000000099", de_nome: "Contato", para_nome: "Proposta" }, funil: { de: FUNIL, para: FUNIL } } });
    expect(gatilhoBate(d, novaProposta, { etapas }).bate).toBe(true);
    expect(gatilhoBate(d, evento({ dados: { mudou: ["responsavel"], responsavel: { de: null, para: ANA, tipo: "assumido" } } }), { etapas }).motivo).toBe("O lead não mudou de coluna.");
  });
  it("funil_id só filtra quando nenhum lado escolhe etapas", () => {
    const d = def({ tipo: "lead_mudou_coluna", funil_id: "outro-funil", de: { tipo: "qualquer" }, para: { tipo: "qualquer" } });
    expect(gatilhoBate(d, mudouColuna(NOVO, CONTATO), { etapas }).motivo).toBe("A mudança não foi no funil escolhido.");
  });
});

describe("gatilhoBate: os outros 4 gatilhos", () => {
  it("lead_criado: funil e origem (origem sem diferenciar caixa)", () => {
    const d = def({ tipo: "lead_criado", funis: [FUNIL], origens: ["Site"] });
    expect(gatilhoBate(d, evento({ tipo: "lead_criado", dados: { funil_id: FUNIL, etapa_id: NOVO, origem: "site" } })).bate).toBe(true);
    expect(gatilhoBate(d, evento({ tipo: "lead_criado", dados: { funil_id: FUNIL, origem: "indicacao" } })).motivo).toBe("O lead veio de outra origem.");
    expect(gatilhoBate(d, evento({ tipo: "lead_criado", dados: { funil_id: "outro", origem: "site" } })).motivo).toBe("O lead chegou em outro funil.");
    expect(gatilhoBate(def({ tipo: "lead_criado", funis: [], origens: [] }), mudouColuna(NOVO, CONTATO)).motivo).toBe("Não é um lead novo.");
  });
  it("responsavel_mudou: qualquer pessoa ou as escolhidas", () => {
    const qualquer = def({ tipo: "responsavel_mudou", para_usuarios: [] });
    const ev = evento({ dados: { mudou: ["responsavel"], responsavel: { de: null, para: ANA, tipo: "assumido" } } });
    expect(gatilhoBate(qualquer, ev).bate).toBe(true);
    expect(gatilhoBate(def({ tipo: "responsavel_mudou", para_usuarios: ["outra"] }), ev).motivo).toBe("O lead foi para outra pessoa.");
    expect(gatilhoBate(qualquer, mudouColuna(NOVO, CONTATO)).motivo).toBe("O responsável não mudou.");
  });
  it("agendamento: só os eventos escolhidos", () => {
    const d = def({ tipo: "agendamento", eventos: ["realizado", "faltou"] });
    expect(gatilhoBate(d, evento({ tipo: "agendamento", dados: { evento: "faltou" } })).bate).toBe(true);
    expect(gatilhoBate(d, evento({ tipo: "agendamento", dados: { evento: "marcado" } })).motivo).toBe("O compromisso não teve a mudança escolhida.");
    expect(gatilhoBate(d, mudouColuna(NOVO, CONTATO)).motivo).toBe("Não é um compromisso.");
  });
  it("parado_na_coluna: só o aviso dirigido a esta automação", () => {
    const d = def({ tipo: "parado_na_coluna", funil_id: FUNIL, etapas: [PROPOSTA], quantidade: 2, unidade: "dias" });
    expect(gatilhoBate(d, evento({ tipo: "parado_na_coluna", automacao_id: AUTO, dados: { etapa_id: PROPOSTA } }), { automacaoId: AUTO }).bate).toBe(true);
    expect(gatilhoBate(d, evento({ tipo: "parado_na_coluna", automacao_id: "outra", dados: {} }), { automacaoId: AUTO }).motivo).toBe("O aviso de lead parado é de outra automação.");
  });
  it("sem gatilho ou sem evento não bate", () => {
    expect(gatilhoBate(def(null), mudouColuna(NOVO, CONTATO)).motivo).toBe("A automação ainda não tem gatilho.");
    expect(gatilhoBate(def({ tipo: "lead_criado", funis: [], origens: [] }), null).motivo).toBe("Sem evento.");
  });
});

describe("etapaNoGatilho e guardaDaEspera", () => {
  const lead = (extra: Partial<Lead> = {}): Lead => ({
    id: "lead",
    empresa_id: "emp",
    nome: "Maria",
    telefone: null,
    email: null,
    funil_id: FUNIL,
    etapa_id: PROPOSTA,
    responsavel_id: null,
    origem: null,
    status: "ativo",
    valor_estimado_centavos: null,
    etiquetas: [],
    etapa_desde: "2026-12-05T12:00:00.000Z",
    criado_em: "2026-12-01T12:00:00.000Z",
    ...extra,
  });

  it("mudou de coluna e ainda está lá: guarda o destino com o etapa_desde do lead", () => {
    const g = etapaNoGatilho(mudouColuna(CONTATO, PROPOSTA), lead(), etapas);
    expect(g).toEqual({ funil_id: FUNIL, etapa_id: PROPOSTA, etapa_nome: "Proposta", etapa_desde: "2026-12-05T12:00:00.000Z" });
    expect(guardaDaEspera(g, lead()).ok).toBe(true);
  });
  it("já saiu quando o evento foi processado: etapa_desde vira a hora do evento e a guarda falha depois", () => {
    const g = etapaNoGatilho(mudouColuna(CONTATO, PROPOSTA), lead({ etapa_id: CONTATO }), etapas);
    expect(g.etapa_desde).toBe("2026-12-05T12:00:00.000Z");
    expect(guardaDaEspera(g, lead({ etapa_id: CONTATO }))).toEqual({ ok: false, motivo: "Saiu da coluna antes da espera acabar" });
  });
  it("saiu e voltou (outro etapa_desde) não conta como ficou", () => {
    const g = etapaNoGatilho(mudouColuna(CONTATO, PROPOSTA), lead(), etapas);
    expect(guardaDaEspera(g, lead({ etapa_desde: "2026-12-06T08:00:00.000Z" })).ok).toBe(false);
    expect(guardaDaEspera(undefined, lead()).ok).toBe(false);
  });
  it("parado e os outros gatilhos: onde o lead está", () => {
    expect(etapaNoGatilho(evento({ tipo: "parado_na_coluna", automacao_id: AUTO, dados: { funil_id: FUNIL, etapa_id: PROPOSTA, etapa_nome: "Proposta", etapa_desde: "2026-12-01T00:00:00.000Z" } }), lead(), etapas).etapa_desde).toBe("2026-12-01T00:00:00.000Z");
    expect(etapaNoGatilho(evento({ tipo: "lead_criado", dados: {} }), lead(), etapas)).toEqual({ funil_id: FUNIL, etapa_id: PROPOSTA, etapa_nome: "Proposta", etapa_desde: "2026-12-05T12:00:00.000Z" });
  });
});
