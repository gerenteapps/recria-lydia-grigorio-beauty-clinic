// Ação "Avisar no sino" (avisar_no_sino): uma linha em `notificacao` (0001) para cada
// pessoa escolhida, com link para a ficha do lead. Tenta de novo uma vez, depois de 1 min.

import { LIMITES } from "../definicao";
import { ErroDeAcao } from "../erros";
import { alertasDeVariaveis, renderizar } from "../renderizar";
import type { PassoDoTipo } from "../tipos";
import { conferirPessoa, cortar, emLista, linkDoLead, pular, resolverDestinatario, type Acao } from "./comum";

export interface PlanoDoAviso {
  usuarios: { id: string; nome: string }[];
  titulo: string;
  corpo: string;
  link: string;
}

const aviso: Acao<PlanoDoAviso> = {
  tipo: "avisar_no_sino",
  externa: false,
  idempotente: false,
  esperas: [60_000],
  maxTentativas: () => 2,

  async preparar(ctx) {
    const passo = ctx.passo as PassoDoTipo<"avisar_no_sino">;
    const alertas: string[] = [];
    const usuarios: { id: string; nome: string }[] = [];
    let semResponsavel = false;
    let inativa = 0;
    for (const d of passo.para ?? []) {
      const id = await resolverDestinatario(d, ctx);
      if (!id) {
        if (d.tipo === "responsavel_do_lead") semResponsavel = true;
        continue;
      }
      if (usuarios.some((u) => u.id === id)) continue;
      const c = await conferirPessoa(id, ctx);
      if (!c.ok) {
        inativa += 1;
        continue;
      }
      usuarios.push({ id: c.pessoa.id, nome: c.pessoa.nome });
    }
    if (usuarios.length === 0) return pular(semResponsavel ? "SEM_RESPONSAVEL" : "PESSOA_INATIVA");
    if (semResponsavel) alertas.push("O lead está sem responsável: ele não seria avisado.");
    if (inativa > 0) alertas.push(`${inativa === 1 ? "1 pessoa escolhida não está" : `${inativa} pessoas escolhidas não estão`} mais ativa no sistema.`);

    const titulo = renderizar(passo.titulo, ctx.vars).trim().slice(0, LIMITES.titulo) || ctx.automacao.nome;
    const corpo = renderizar(passo.texto, ctx.vars).trim().slice(0, LIMITES.textoDoSino);
    alertas.push(...alertasDeVariaveis(passo.titulo, ctx.vars, ctx.automacao.gatilhoTipo), ...alertasDeVariaveis(passo.texto, ctx.vars, ctx.automacao.gatilhoTipo));

    return {
      plano: { usuarios, titulo, corpo, link: linkDoLead(ctx) },
      previa: corpo ? `${titulo}\n${corpo}` : titulo,
      texto: `Avisaria no sino: ${emLista(usuarios.map((u) => u.nome))} — "${cortar(titulo)}"`,
      alertas,
    };
  },

  async aplicar(plano, ctx) {
    const n = await ctx.banco.notificar(
      plano.usuarios.map((u) => ({
        empresa_id: ctx.empresaId,
        usuario_id: u.id,
        tipo: "automacao",
        titulo: plano.titulo,
        corpo: plano.corpo || null,
        link: plano.link,
      })),
    );
    if (!n) throw new ErroDeAcao("ERRO_INTERNO", { transitorio: true, detalhe: "o aviso não foi gravado (notificacao)" });
    return { resultado: { notificados: n, previa: plano.titulo } };
  },
};

export default aviso;
