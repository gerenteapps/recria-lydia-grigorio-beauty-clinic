// Ação "Mandar WhatsApp ao lead" (enviar_whatsapp, 0010): o texto (com variáveis) sai pelo número da
// empresa na UAZAPI e fica na conversa do lead como "automático". Fala com fora do sistema: não
// repete às cegas (o envio que entregou e perdeu a resposta viraria mensagem dobrada); só tenta de
// novo quando a UAZAPI recusou ou o limite por hora segurou. Respeita o "não quero mensagens
// automáticas" do lead e os limites por número (30 por hora, 200 por dia).

import { ErroDeAcao } from "../erros";
import { alertasDeVariaveis, renderizar } from "../renderizar";
import type { PassoDoTipo } from "../tipos";
import { cortar, pular, type Acao } from "./comum";

export interface PlanoDoWhatsapp {
  texto: string;
}

const whatsapp: Acao<PlanoDoWhatsapp> = {
  tipo: "enviar_whatsapp",
  externa: true,
  idempotente: false,
  esperas: [5 * 60_000, 15 * 60_000],
  maxTentativas: () => 3,

  async preparar(ctx) {
    const passo = ctx.passo as PassoDoTipo<"enviar_whatsapp">;
    if (!ctx.lead.telefone) return pular("LEAD_SEM_TELEFONE");
    const texto = renderizar(passo.texto, ctx.vars).trim().slice(0, 4000);
    if (!texto) return pular("SEM_TEXTO");
    return {
      plano: { texto },
      previa: texto,
      texto: `Mandaria no WhatsApp de ${ctx.lead.nome}: "${cortar(texto)}"`,
      alertas: alertasDeVariaveis(passo.texto, ctx.vars, ctx.automacao.gatilhoTipo),
    };
  },

  async aplicar(plano, ctx) {
    if (!ctx.banco.enviarWhatsapp) throw new ErroDeAcao("SEM_WHATSAPP");
    const r = await ctx.banco.enviarWhatsapp({ empresaId: ctx.empresaId, leadId: ctx.lead.id, texto: plano.texto });
    if (r.ok) return { resultado: { mensagem_id: r.mensagemId } };
    throw new ErroDeAcao(r.codigo, { transitorio: r.transitorio, pular: r.pular, detalhe: r.detalhe });
  },
};

export default whatsapp;
