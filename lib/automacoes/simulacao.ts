// Automações: "Testar com um lead".
// Monta um cenário com o lead como ele está agora ("Simulando que Maria acabou de
// entrar em Proposta."), confere o gatilho e as condições e roda o `preparar` de cada
// passo: o texto já montado, para quem iria, quando sairia e os alertas.
// NADA é gravado nem enviado: só leituras.

import type { ContextoDaAcao } from "./acoes/comum";
import { acaoDoPasso } from "./acoes";
import type { Banco } from "./banco";
import { avaliarCondicoes, fraseDaCondicao } from "./condicoes";
import { gatilhoBate } from "./correspondencia";
import { mensagemDaFalha, normalizarDefinicao, ROTULO_DO_PASSO, validarDefinicao, errosDe } from "./definicao";
import { comoErroDeAcao } from "./erros";
import { duracao } from "./frase";
import type { Definicao, EventoDaFila, Lead, Passo, ResumoDoEvento, TipoDeGatilho } from "./tipos";

/** O id da automação ainda não salva (o "parado na coluna" compara o id). */
export const AUTOMACAO_NAO_SALVA = "00000000-0000-4000-8000-000000000000";

export interface PassoSimulado {
  indice: number;
  tipo: Passo["tipo"];
  rotulo: string;
  /** O que o passo faria ("Criaria a tarefa … para Ana, prazo 28/10 às 14:00"). */
  texto: string;
  previa: string | null;
  alertas: string[];
  pulado: boolean;
  erro: string | null;
}

export interface ResultadoDaSimulacao {
  cenario: string;
  gatilho: { bate: boolean; motivo: string | null };
  condicoes: { ok: boolean; falharam: string[] };
  passos: PassoSimulado[];
  problemas: string[];
}

export interface DepsDoSimulador {
  banco: Banco;
  agora: () => Date;
  carregarVars: (empresaId: string, lead: Lead, evento: ResumoDoEvento | undefined, automacao: { nome: string }) => Promise<Record<string, string>>;
  montarCtx: (x: { empresaId: string; automacao: ContextoDaAcao["automacao"]; execucao: null; passo: Passo; indice: number; lead: Lead; vars: Record<string, string>; evento?: ResumoDoEvento | null; simulacao: true }) => ContextoDaAcao;
}

const primeiroNome = (nome: string | null | undefined): string => String(nome ?? "").trim().split(/\s+/)[0] || "o lead";

export function criarSimulador({ banco, agora, carregarVars, montarCtx }: DepsDoSimulador) {
  /** O evento de mentira (o formato da fila) e a frase do cenário. */
  async function montarCenario(def: Definicao, lead: Lead, empresaId: string, usuarioId: string | null, automacaoId: string): Promise<{ evento: EventoDaFila; cenario: string }> {
    const g = def.gatilho!;
    const nome = primeiroNome(lead.nome);
    const atual = lead.etapa_id ? (await banco.etapas(empresaId, [lead.etapa_id])).get(lead.etapa_id) : undefined;
    const base = {
      id: 0,
      empresa_id: empresaId,
      lead_id: lead.id,
      automacao_id: null as string | null,
      ator: "usuario" as const,
      ator_usuario_id: usuarioId,
      origem_automacao_id: null,
      origem_execucao_id: null,
      profundidade: 0,
      ocorrido_em: agora().toISOString(),
      status: "processando" as const,
      tentativas: 1,
      disponivel_em: agora().toISOString(),
      locked_until: null,
    };
    switch (g.tipo) {
      case "lead_mudou_coluna": {
        const deId = g.de.tipo === "etapas" ? (g.de.ids[0] ?? null) : null;
        const de = deId ? ((await banco.etapas(empresaId, [deId])).get(deId) ?? null) : null;
        const deNome = de?.nome ?? (g.de.tipo === "nome" ? g.de.nome : null);
        return {
          evento: {
            ...base,
            tipo: "lead_alterado",
            dados: {
              mudou: ["coluna"],
              etapa: { de_id: de?.id ?? null, de_nome: deNome, para_id: atual?.id ?? null, para_nome: atual?.nome ?? null, para_tipo: atual?.tipo ?? null },
              funil: { de: de?.funil_id ?? lead.funil_id, para: lead.funil_id },
            },
          },
          cenario: `Simulando que ${nome} acabou de entrar em ${atual?.nome ?? "a coluna atual"}${deNome ? `, vindo de ${deNome}` : ""}.`,
        };
      }
      case "lead_criado":
        return {
          evento: { ...base, tipo: "lead_criado", dados: { funil_id: lead.funil_id, etapa_id: lead.etapa_id, etapa_nome: atual?.nome ?? null, origem: lead.origem, responsavel_id: lead.responsavel_id } },
          cenario: `Simulando que ${nome} acabou de chegar${lead.origem ? ` pela origem ${lead.origem}` : ""}.`,
        };
      case "responsavel_mudou":
        return {
          evento: { ...base, tipo: "lead_alterado", dados: { mudou: ["responsavel"], responsavel: { de: null, para: lead.responsavel_id, tipo: lead.responsavel_id ? "assumido" : "liberado" } } },
          cenario: `Simulando que ${nome} acabou de ganhar o responsável de agora.`,
        };
      case "agendamento": {
        const ev = g.eventos[0] ?? "marcado";
        return {
          evento: { ...base, tipo: "agendamento", dados: { compromisso_id: null, evento: ev, inicio_em: agora().toISOString(), titulo: "Compromisso de teste", responsavel_id: lead.responsavel_id } },
          cenario: `Simulando um compromisso de ${nome} ${ev === "marcado" ? "marcado agora" : ev === "realizado" ? "realizado agora" : ev === "faltou" ? "em que o lead faltou" : "cancelado agora"}.`,
        };
      }
      case "parado_na_coluna":
        return {
          evento: { ...base, tipo: "parado_na_coluna", automacao_id: automacaoId, dados: { automacao_id: automacaoId, funil_id: lead.funil_id, etapa_id: lead.etapa_id, etapa_nome: atual?.nome ?? null, etapa_desde: lead.etapa_desde } },
          cenario: `Simulando que ${nome} está há ${duracao(g.quantidade, g.unidade)} parado em ${atual?.nome ?? "a coluna atual"}.`,
        };
      default:
        return { evento: { ...base, tipo: "lead_criado", dados: {} }, cenario: `Simulando com ${nome}.` };
    }
  }

  async function simular({ definicao, leadId, empresaId, usuarioId, automacaoId = AUTOMACAO_NAO_SALVA, nome = "Automação em teste" }: { definicao: unknown; leadId: string; empresaId: string; usuarioId: string | null; automacaoId?: string; nome?: string }): Promise<ResultadoDaSimulacao> {
    const def = normalizarDefinicao(definicao);
    const problemas = errosDe(validarDefinicao(def, { nivel: "rascunho" })).map((p) => p.mensagem);
    const lead = await banco.lead(empresaId, leadId);
    if (!lead) return { cenario: "O lead não foi encontrado.", gatilho: { bate: false, motivo: "Lead não encontrado." }, condicoes: { ok: false, falharam: [] }, passos: [], problemas };
    if (!def.gatilho) return { cenario: "A automação ainda não tem gatilho.", gatilho: { bate: false, motivo: "Escolha o gatilho." }, condicoes: { ok: true, falharam: [] }, passos: [], problemas };

    const { evento, cenario } = await montarCenario(def, lead, empresaId, usuarioId, automacaoId);
    const d = evento.dados;
    const etapaDoEvento = (d.etapa && typeof d.etapa === "object" ? d.etapa : {}) as Record<string, unknown>;
    const ids = [lead.etapa_id, etapaDoEvento.de_id as string | null, etapaDoEvento.para_id as string | null, ...(def.gatilho.tipo === "lead_mudou_coluna" ? [def.gatilho.de, def.gatilho.para].flatMap((a) => (a.tipo === "etapas" ? a.ids : [])) : []), ...(def.gatilho.tipo === "parado_na_coluna" ? def.gatilho.etapas : [])];
    const etapas = await banco.etapas(empresaId, ids);
    const gatilho = gatilhoBate(def, evento, { automacaoId, etapas });

    const [usuarios, funis] = await Promise.all([banco.usuarios(empresaId, def.condicoes.items.map((c) => (c.campo === "responsavel_id" ? String(c.valor ?? "") : null))), banco.funis(empresaId, def.condicoes.items.map((c) => (c.campo === "funil_id" ? String(c.valor ?? "") : null)))]);
    const nomes = { usuarios: new Map([...usuarios].map(([id, u]) => [id, u.nome])), funis: new Map([...funis].map(([id, f]) => [id, f.nome])) };
    const cond = avaliarCondicoes(def.condicoes, lead);
    const condicoes = { ok: cond.ok, falharam: cond.falharam.map((i) => fraseDaCondicao(def.condicoes.items[i]!, nomes)) };

    const resumo: ResumoDoEvento = { id: null, tipo: evento.tipo, ator: evento.ator, ator_usuario_id: usuarioId, ocorrido_em: evento.ocorrido_em, profundidade: 0, origem_automacao_id: null, dados: evento.dados };
    const vars = await carregarVars(empresaId, lead, resumo, { nome });
    const automacao = { id: automacaoId, nome, donoId: usuarioId, gatilhoTipo: def.gatilho.tipo as TipoDeGatilho };
    const passos: PassoSimulado[] = [];
    for (const [indice, passo] of def.passos.entries()) {
      const rotulo = ROTULO_DO_PASSO[passo.tipo];
      if (passo.tipo === "esperar") {
        passos.push({ indice, tipo: passo.tipo, rotulo, texto: `Esperaria ${duracao(passo.quantidade, passo.unidade)}${passo.guarda === "ainda_na_coluna" ? " e só seguiria se o lead ainda estivesse na coluna" : ""}`, previa: null, alertas: [], pulado: false, erro: null });
        continue;
      }
      const acao = acaoDoPasso(passo.tipo);
      if (!acao) {
        passos.push({ indice, tipo: passo.tipo, rotulo, texto: "", previa: null, alertas: [], pulado: false, erro: "Tipo de passo desconhecido." });
        continue;
      }
      try {
        const prep = await acao.preparar(montarCtx({ empresaId, automacao, execucao: null, passo, indice, lead, vars, evento: resumo, simulacao: true }));
        if (prep.pular) passos.push({ indice, tipo: passo.tipo, rotulo, texto: prep.motivo ?? mensagemDaFalha(prep.codigo), previa: null, alertas: [], pulado: true, erro: null });
        else passos.push({ indice, tipo: passo.tipo, rotulo, texto: prep.texto, previa: prep.previa, alertas: prep.alertas, pulado: false, erro: null });
      } catch (e) {
        const erro = comoErroDeAcao(e);
        passos.push({ indice, tipo: passo.tipo, rotulo, texto: "", previa: null, alertas: [], pulado: false, erro: erro.message });
      }
    }
    return { cenario, gatilho, condicoes, passos, problemas };
  }

  return { simular };
}
