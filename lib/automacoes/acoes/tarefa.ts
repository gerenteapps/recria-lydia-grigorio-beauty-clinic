// Ação "Criar tarefa" (criar_tarefa): grava em `atividade` (módulo Atividades, 0004)
// com origem 'automacao', (automacao_execucao_id, automacao_passo) e prioridade normal.
// O índice único parcial da 0004 faz 23505 valer como "esta execução já criou a
// tarefa" (uma tentativa anterior caiu no meio): feito, sem duplicar.
// Lead sem responsável e passo "para o responsável": cai para quem criou a automação.

import { emMinutos, LIMITES } from "../definicao";
import { ErroDeAcao } from "../erros";
import { alertasDeVariaveis, diaEHoraSp, renderizar } from "../renderizar";
import type { PassoDoTipo } from "../tipos";
import { conferirPessoa, cortar, pular, resolverDestinatario, type Acao } from "./comum";

export interface PlanoDaTarefa {
  responsavelId: string;
  nome: string;
  titulo: string;
  descricao: string;
  venceEm: string;
}

const tarefa: Acao<PlanoDaTarefa> = {
  tipo: "criar_tarefa",
  externa: false,
  idempotente: true,
  esperas: [30_000, 120_000, 600_000, 1_800_000],
  maxTentativas: () => 5,

  async preparar(ctx) {
    const passo = ctx.passo as PassoDoTipo<"criar_tarefa">;
    const alertas: string[] = [];
    let responsavelId = await resolverDestinatario(passo.para, ctx);
    if (!responsavelId && passo.para.tipo === "responsavel_do_lead") {
      responsavelId = await resolverDestinatario({ tipo: "dono" }, ctx);
      if (!responsavelId) return pular("SEM_RESPONSAVEL");
      alertas.push("O lead está sem responsável: a tarefa iria para quem criou a automação.");
    }
    const conferida = await conferirPessoa(responsavelId, ctx);
    if (!conferida.ok) throw new ErroDeAcao(conferida.codigo);

    const titulo = renderizar(passo.titulo, ctx.vars).trim().slice(0, LIMITES.titulo) || "Tarefa";
    const descricao = renderizar(passo.descricao, ctx.vars).trim().slice(0, LIMITES.texto);
    const minutos = emMinutos(passo.prazo?.quantidade, passo.prazo?.unidade);
    const venceEm = new Date(ctx.agora().getTime() + (Number.isFinite(minutos) ? minutos : 0) * 60_000).toISOString();
    alertas.push(...alertasDeVariaveis(passo.titulo, ctx.vars, ctx.automacao.gatilhoTipo), ...alertasDeVariaveis(passo.descricao, ctx.vars, ctx.automacao.gatilhoTipo));

    return {
      plano: { responsavelId: conferida.pessoa.id, nome: conferida.pessoa.nome, titulo, descricao, venceEm },
      previa: descricao ? `${titulo}\n${descricao}` : titulo,
      texto: `Criaria a tarefa "${cortar(titulo)}" para ${conferida.pessoa.nome}, prazo ${diaEHoraSp(venceEm)}`,
      alertas,
    };
  },

  async aplicar(plano, ctx) {
    if (!ctx.execucao) throw new ErroDeAcao("ERRO_INTERNO", { detalhe: "aplicar sem execução" });
    const r = await ctx.banco.criarAtividade({
      empresa_id: ctx.empresaId,
      titulo: plano.titulo,
      descricao: plano.descricao || null,
      status: "pendente",
      prioridade: 2,
      vence_em: plano.venceEm,
      responsavel_id: plano.responsavelId,
      lead_id: ctx.lead.id,
      origem: "automacao",
      automacao_execucao_id: ctx.execucao.id,
      automacao_passo: ctx.indice,
      criado_por: ctx.automacao.donoId,
    });
    const atividadeId = r.duplicada ? await ctx.banco.atividadeDaExecucao(ctx.execucao.id, ctx.indice) : r.id;
    return { resultado: { para: plano.nome, previa: plano.titulo, atividade_id: atividadeId, ja_existia: r.duplicada } };
  },
};

export default tarefa;
