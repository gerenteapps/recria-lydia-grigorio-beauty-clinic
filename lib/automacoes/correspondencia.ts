// Automações: o evento da fila bate com o gatilho? E a guarda da espera.
// Porte de academy-system/server/lib/automacoes/correspondencia.js para o
// modelo da Recr.ia: o lead guarda etapa_id (FK) e funil_id, então o "nome" de
// uma coluna só entra quando o alvo é { tipo: "nome" } (vale em qualquer funil).
// Tudo puro: quem chama já leu as etapas que importam (Map id → etapa).

import type { AlvoDeEtapa, Definicao, Etapa, EtapaNoGatilho, EventoDaFila, Lead, ResumoDoEvento, TipoDeGatilho } from "./tipos";

/** Minúsculas, sem acento, só letras e números separados por um espaço. */
export function normalizarRotulo(s: unknown): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

type EventoLido = Pick<EventoDaFila, "tipo" | "dados" | "automacao_id"> & Partial<Pick<EventoDaFila, "ator" | "ator_usuario_id" | "ocorrido_em">>;

const lista = (x: unknown): string[] => (Array.isArray(x) ? x.map(String) : []);
const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const texto = (x: unknown): string | null => (typeof x === "string" && x !== "" ? x : null);

/** Os tipos de gatilho que um evento da fila pode disparar. */
export function tiposDoEvento(evento: EventoLido | null | undefined): TipoDeGatilho[] {
  const mudou = lista(evento?.dados?.mudou);
  switch (evento?.tipo) {
    case "lead_criado":
      return ["lead_criado"];
    case "lead_alterado": {
      const tipos: TipoDeGatilho[] = [];
      if (mudou.includes("coluna") || mudou.includes("funil")) tipos.push("lead_mudou_coluna");
      if (mudou.includes("responsavel")) tipos.push("responsavel_mudou");
      return tipos;
    }
    case "agendamento":
      return ["agendamento"];
    case "parado_na_coluna":
      return ["parado_na_coluna"];
    default:
      return [];
  }
}

export interface Correspondencia {
  bate: boolean;
  motivo: string | null;
}

const sim: Correspondencia = { bate: true, motivo: null };
const nao = (motivo: string): Correspondencia => ({ bate: false, motivo });

interface Lado {
  id: string | null;
  nome: string | null;
  funil: string | null;
}

/** Um lado (de/para) da mudança de coluna bate com o alvo da automação? */
function ladoBate(alvo: AlvoDeEtapa | undefined, lado: Lado, etapas: Map<string, Etapa>): boolean {
  if (!alvo || alvo.tipo === "qualquer") return true;
  if (alvo.tipo === "nome") return !!lado.nome && normalizarRotulo(lado.nome) === normalizarRotulo(alvo.nome);
  return alvo.ids.some((id) => {
    if (lado.id && id === lado.id) return true;
    // A coluna foi recriada com o mesmo nome no mesmo funil: ainda vale.
    const etapa = etapas.get(id);
    return !!etapa && !!lado.funil && etapa.funil_id === lado.funil && !!lado.nome && etapa.nome === lado.nome;
  });
}

/** Os dois lados de uma mudança de coluna, com o funil de cada um. */
export function ladosDaMudanca(dados: Record<string, unknown>, etapas: Map<string, Etapa> = new Map(), funilAtual: string | null = null): { de: Lado; para: Lado } {
  const etapa = obj(dados.etapa);
  const funil = obj(dados.funil);
  const paraId = texto(etapa.para_id);
  const deId = texto(etapa.de_id);
  const funilPara = texto(funil.para) ?? (paraId ? etapas.get(paraId)?.funil_id : undefined) ?? funilAtual;
  const funilDe = texto(funil.de) ?? (deId ? etapas.get(deId)?.funil_id : undefined) ?? funilPara;
  return {
    de: { id: deId, nome: texto(etapa.de_nome), funil: funilDe ?? null },
    para: { id: paraId, nome: texto(etapa.para_nome), funil: funilPara ?? null },
  };
}

/**
 * O evento dispara a automação?
 * @param ctx.automacaoId  a automação avaliada (o "parado" é dirigido a uma só)
 * @param ctx.etapas       as citadas pela automação e pelo evento (nome atual)
 */
export function gatilhoBate(definicao: Definicao, evento: EventoLido | null | undefined, ctx: { automacaoId?: string | null; etapas?: Map<string, Etapa> } = {}): Correspondencia {
  const g = definicao.gatilho;
  if (!g) return nao("A automação ainda não tem gatilho.");
  if (!evento) return nao("Sem evento.");
  const etapas = ctx.etapas ?? new Map<string, Etapa>();
  const d = obj(evento.dados);
  const mudou = lista(d.mudou);

  switch (g.tipo) {
    case "lead_mudou_coluna": {
      if (evento.tipo !== "lead_alterado" || !(mudou.includes("coluna") || mudou.includes("funil"))) return nao("O lead não mudou de coluna.");
      const { de, para } = ladosDaMudanca(d, etapas);
      if (!ladoBate(g.de, de, etapas)) return nao("O lead não saiu da coluna escolhida.");
      if (!ladoBate(g.para, para, etapas)) return nao("O lead não entrou na coluna escolhida.");
      if (g.funil_id && g.de.tipo !== "etapas" && g.para.tipo !== "etapas") {
        if (para.funil !== g.funil_id && de.funil !== g.funil_id) return nao("A mudança não foi no funil escolhido.");
      }
      return sim;
    }
    case "lead_criado": {
      if (evento.tipo !== "lead_criado") return nao("Não é um lead novo.");
      const funil = texto(d.funil_id);
      if (g.funis.length > 0 && (!funil || !g.funis.includes(funil))) return nao("O lead chegou em outro funil.");
      const origem = texto(d.origem);
      if (g.origens.length > 0 && !g.origens.some((o) => normalizarRotulo(o) === normalizarRotulo(origem))) return nao("O lead veio de outra origem.");
      return sim;
    }
    case "agendamento": {
      if (evento.tipo !== "agendamento") return nao("Não é um compromisso.");
      const ev = texto(d.evento);
      if (!ev || !(g.eventos as string[]).includes(ev)) return nao("O compromisso não teve a mudança escolhida.");
      return sim;
    }
    case "parado_na_coluna":
      if (evento.tipo !== "parado_na_coluna" || !evento.automacao_id || evento.automacao_id !== ctx.automacaoId) return nao("O aviso de lead parado é de outra automação.");
      return sim;
    case "responsavel_mudou": {
      const r = obj(d.responsavel);
      if (evento.tipo !== "lead_alterado" || !mudou.includes("responsavel") || !d.responsavel) return nao("O responsável não mudou.");
      const para = texto(r.para);
      if (g.para_usuarios.length > 0 && (!para || !g.para_usuarios.includes(para))) return nao("O lead foi para outra pessoa.");
      return sim;
    }
    default:
      return nao("Gatilho desconhecido.");
  }
}

const mesmoInstante = (a: string | null, b: string | null): boolean => {
  if (!a || !b) return a === b;
  const x = Date.parse(a);
  const y = Date.parse(b);
  return Number.isFinite(x) && Number.isFinite(y) ? x === y : a === b;
};

/**
 * Onde o lead estava quando a automação começou — o que a guarda "só se ainda
 * estiver na coluna" compara depois da espera.
 *  - parado: os dados do aviso;
 *  - mudou de coluna: o destino da mudança; se o lead já não está lá quando o
 *    evento é processado, etapa_desde fica a hora do evento (voltar depois dá
 *    outro etapa_desde e a guarda não passa);
 *  - os outros gatilhos: onde o lead está agora.
 */
export function etapaNoGatilho(evento: ResumoDoEvento | EventoLido, lead: Lead, etapas: Map<string, Etapa> = new Map()): EtapaNoGatilho {
  const d = obj(evento.dados);
  if (evento.tipo === "parado_na_coluna") {
    return { funil_id: texto(d.funil_id), etapa_id: texto(d.etapa_id), etapa_nome: texto(d.etapa_nome), etapa_desde: texto(d.etapa_desde) };
  }
  const mudou = lista(d.mudou);
  if (evento.tipo === "lead_alterado" && (mudou.includes("coluna") || mudou.includes("funil")) && d.etapa) {
    const { para } = ladosDaMudanca(d, etapas, lead.funil_id);
    const aindaLa = lead.etapa_id === para.id;
    return { funil_id: para.funil, etapa_id: para.id, etapa_nome: para.nome, etapa_desde: aindaLa ? lead.etapa_desde : (texto(evento.ocorrido_em) ?? null) };
  }
  const atual = lead.etapa_id ? etapas.get(lead.etapa_id) : undefined;
  return { funil_id: lead.funil_id, etapa_id: lead.etapa_id, etapa_nome: atual?.nome ?? null, etapa_desde: lead.etapa_desde };
}

/**
 * "Só se ainda estiver na coluna", depois da espera: a mesma etapa (pelo id;
 * renomear não tira o lead dela) e o mesmo etapa_desde (saiu e voltou não conta).
 */
export function guardaDaEspera(noGatilho: EtapaNoGatilho | undefined, lead: Lead | null): { ok: boolean; motivo: string | null } {
  const saiu = { ok: false, motivo: "Saiu da coluna antes da espera acabar" };
  if (!noGatilho || !lead) return saiu;
  if (!noGatilho.etapa_id || lead.etapa_id !== noGatilho.etapa_id) return saiu;
  if (noGatilho.etapa_desde && lead.etapa_desde && !mesmoInstante(noGatilho.etapa_desde, lead.etapa_desde)) return saiu;
  return { ok: true, motivo: null };
}
