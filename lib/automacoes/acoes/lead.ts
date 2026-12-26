// Ações que mexem no lead: mover (coluna) e trocar o responsável.
// Uma porta só: a RPC automacao_mexer_no_lead (0005). Ela trava o lead, confere a
// guarda "ainda está como eu li" (p_esperado) e põe o GUC recria.ator = 'automacao'
// (o gatilho de captura sabe que foi a automação e soma 1 na profundidade da cadeia).
// preparar só lê: resolve a coluna e a pessoa pelo id (renomear não quebra).

import { ErroDeAcao } from "../erros";
import type { PassoDoTipo } from "../tipos";
import { conferirPessoa, nomeDoLead, pular, resolverDestinatario, type Acao, type ContextoDaAcao } from "./comum";

export interface PlanoDoLead {
  patch: Record<string, string | null>;
  esperado: Record<string, string | null>;
  de: string | null;
  para: string | null;
}

const base = {
  externa: false,
  idempotente: true,
  esperas: [30_000, 120_000, 600_000, 1_800_000],
  maxTentativas: () => 5,
};

/** Aplica pela RPC. `destinoInvalido`: o código quando o banco recusa o destino. */
async function mexer(plano: PlanoDoLead, ctx: ContextoDaAcao, destinoInvalido: string): Promise<{ resultado: Record<string, unknown> }> {
  if (!ctx.execucao) throw new ErroDeAcao("ERRO_INTERNO", { detalhe: "aplicar sem execução" });
  const r = await ctx.banco.mexerNoLead({
    empresaId: ctx.empresaId,
    leadId: ctx.lead.id,
    automacaoId: ctx.automacao.id,
    execucaoId: ctx.execucao.id,
    passo: ctx.indice,
    profundidade: ctx.execucao.profundidade ?? 0,
    patch: plano.patch,
    esperado: plano.esperado,
  });
  if (r.aplicado) return { resultado: { de: plano.de, para: plano.para } };
  switch (r.motivo) {
    case "mudou_no_meio":
      throw new ErroDeAcao("MUDOU_NO_MEIO", { pular: true });
    case "destino_invalido":
      throw new ErroDeAcao(destinoInvalido, { detalhe: "automacao_mexer_no_lead: destino_invalido" });
    case "lead_sumiu":
      throw new ErroDeAcao(null, { pular: true, mensagem: "O lead foi apagado." });
    default:
      throw new ErroDeAcao("ERRO_INTERNO", { detalhe: `automacao_mexer_no_lead: ${r.motivo ?? "resposta inesperada"}` });
  }
}

export const moverLead: Acao<PlanoDoLead> = {
  ...base,
  tipo: "mover_lead",

  async preparar(ctx) {
    const passo = ctx.passo as PassoDoTipo<"mover_lead">;
    const etapa = (await ctx.banco.etapas(ctx.empresaId, [passo.etapa_id])).get(passo.etapa_id);
    if (!etapa) throw new ErroDeAcao("COLUNA_NAO_EXISTE");
    if (passo.funil_id && etapa.funil_id !== passo.funil_id) throw new ErroDeAcao("COLUNA_NAO_EXISTE", { detalhe: "a coluna não é do funil escolhido" });
    if (ctx.lead.etapa_id === etapa.id) return pular(null, `O lead já estava em ${etapa.nome}.`);
    const atual = ctx.lead.etapa_id ? (await ctx.banco.etapas(ctx.empresaId, [ctx.lead.etapa_id])).get(ctx.lead.etapa_id) : undefined;
    const funil = (await ctx.banco.funis(ctx.empresaId, [etapa.funil_id])).get(etapa.funil_id);
    const alertas: string[] = [];
    if (ctx.lead.funil_id && ctx.lead.funil_id !== etapa.funil_id) alertas.push(`Este passo muda o lead de funil: ele vai para ${funil?.nome ?? "outro funil"}.`);
    return {
      plano: { patch: { etapa_id: etapa.id }, esperado: { etapa_id: ctx.lead.etapa_id ?? null }, de: atual?.nome ?? null, para: etapa.nome },
      previa: null,
      texto: `Moveria ${nomeDoLead(ctx.lead)} para ${etapa.nome}${funil ? ` (${funil.nome})` : ""}`,
      alertas,
    };
  },

  aplicar: (plano, ctx) => mexer(plano, ctx, "COLUNA_NAO_EXISTE"),
};

export const trocarResponsavel: Acao<PlanoDoLead> = {
  ...base,
  tipo: "trocar_responsavel",

  async preparar(ctx) {
    const passo = ctx.passo as PassoDoTipo<"trocar_responsavel">;
    const atual = ctx.lead.responsavel_id ? (await ctx.banco.usuarios(ctx.empresaId, [ctx.lead.responsavel_id])).get(ctx.lead.responsavel_id) : undefined;
    if (passo.para.tipo === "ninguem") {
      if (!ctx.lead.responsavel_id) return pular(null, "O lead já estava sem responsável.");
      return {
        plano: { patch: { responsavel_id: null }, esperado: { responsavel_id: ctx.lead.responsavel_id }, de: atual?.nome ?? null, para: null },
        previa: null,
        texto: `Tiraria o responsável de ${nomeDoLead(ctx.lead)}${atual ? ` (${atual.nome})` : ""}`,
        alertas: [],
      };
    }
    const id = await resolverDestinatario(passo.para, ctx);
    const conferida = await conferirPessoa(id, ctx);
    if (!conferida.ok) throw new ErroDeAcao(conferida.codigo);
    if (ctx.lead.responsavel_id === conferida.pessoa.id) return pular(null, `${conferida.pessoa.nome} já era o responsável.`);
    return {
      plano: { patch: { responsavel_id: conferida.pessoa.id }, esperado: { responsavel_id: ctx.lead.responsavel_id ?? null }, de: atual?.nome ?? null, para: conferida.pessoa.nome },
      previa: null,
      texto: `Passaria ${nomeDoLead(ctx.lead)} para ${conferida.pessoa.nome}`,
      alertas: [],
    };
  },

  // destino_invalido aqui: a pessoa não é mais da empresa.
  aplicar: (plano, ctx) => mexer(plano, ctx, "PESSOA_INATIVA"),
};
