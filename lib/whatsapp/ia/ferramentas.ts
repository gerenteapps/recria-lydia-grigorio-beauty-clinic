import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { diaDaChave, frasePt, horaDeParedeMinutos } from "@/lib/agenda/fuso";
import { normalizarRegra, proximosHorarios, validarHorario, type Intervalo, type RegraAgenda } from "@/lib/agenda/regras";

// As 4 ferramentas da IA do WhatsApp (strict): ver horários livres e marcar pela Agenda (as mesmas
// regras e a mesma checagem de conflito do banco), passar a conversa para uma pessoa e guardar o
// nome e uma observação no lead. A IA só agenda um "inicio" que veio de consultar_horarios.

export const FERRAMENTAS_DA_IA: Anthropic.Tool[] = [
  {
    name: "consultar_horarios",
    description: "Lista os próximos horários livres na agenda da empresa (até 6). Use antes de oferecer horários e antes de agendar.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { dia: { type: ["string", "null"], description: "Dia desejado no formato AAAA-MM-DD, ou null para a partir de hoje." } },
      required: ["dia"],
      additionalProperties: false,
    },
  },
  {
    name: "agendar",
    description: "Marca o horário que a pessoa escolheu. O inicio tem de ser exatamente um dos que consultar_horarios devolveu.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        inicio: { type: "string", description: "O campo inicio de um horário de consultar_horarios (ISO 8601)." },
        titulo: { type: ["string", "null"], description: "O que é o atendimento, em poucas palavras (ex.: Avaliação), ou null." },
      },
      required: ["inicio", "titulo"],
      additionalProperties: false,
    },
  },
  {
    name: "passar_para_humano",
    description: "Passa a conversa para uma pessoa da equipe: a IA para de responder este contato e a equipe é avisada.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { motivo: { type: "string", description: "Em uma frase, por que uma pessoa precisa assumir." } },
      required: ["motivo"],
      additionalProperties: false,
    },
  },
  {
    name: "atualizar_lead",
    description: "Guarda o nome da pessoa e/ou uma observação útil para a equipe na ficha do contato.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        nome: { type: ["string", "null"], description: "Nome que a pessoa disse, ou null." },
        observacao: { type: ["string", "null"], description: "Observação curta para a equipe (interesse, preferência de horário), ou null." },
      },
      required: ["nome", "observacao"],
      additionalProperties: false,
    },
  },
];

export interface ContextoDasFerramentas {
  admin: SupabaseClient;
  leadId: string;
  empresaId: string;
  agora: Date;
  /** Para avisar no sino: o responsável do lead ou os admins. */
  responsavelId: string | null;
}

export type ResultadoDaFerramenta = { conteudo: string; passouParaHumano?: boolean; agendou?: boolean };

async function regraEOcupados(ctx: ContextoDasFerramentas): Promise<{ regra: RegraAgenda; ocupados: Intervalo[] }> {
  const { data: r } = await ctx.admin.from("regra_agenda").select("*").eq("empresa_id", ctx.empresaId).is("responsavel_id", null).limit(1).maybeSingle();
  const regra = normalizarRegra(r as Record<string, unknown> | null);
  const ate = new Date(ctx.agora.getTime() + 15 * 24 * 3_600_000).toISOString();
  const { data: c } = await ctx.admin
    .from("compromisso")
    .select("inicio_em, fim_em")
    .eq("empresa_id", ctx.empresaId)
    .in("status", ["agendado", "confirmado"])
    .gte("fim_em", ctx.agora.toISOString())
    .lte("inicio_em", ate);
  const ocupados = ((c ?? []) as { inicio_em: string; fim_em: string }[]).map((x) => ({ inicio: new Date(x.inicio_em), fim: new Date(x.fim_em) }));
  return { regra, ocupados };
}

async function avisar(ctx: ContextoDasFerramentas, titulo: string, corpo: string): Promise<void> {
  let ids: string[] = [];
  if (ctx.responsavelId) ids = [ctx.responsavelId];
  else {
    const { data } = await ctx.admin.from("usuario").select("id").eq("empresa_id", ctx.empresaId).eq("papel", "admin").eq("ativo", true);
    ids = ((data ?? []) as { id: string }[]).map((u) => u.id);
  }
  if (!ids.length) return;
  await ctx.admin.from("notificacao").insert(ids.map((usuario_id) => ({ empresa_id: ctx.empresaId, usuario_id, tipo: "whatsapp_ia", titulo: titulo.slice(0, 140), corpo: corpo.slice(0, 2000), link: `/crm/leads/${ctx.leadId}?aba=conversa` })));
}

export async function executarFerramenta(nome: string, entrada: unknown, ctx: ContextoDasFerramentas): Promise<ResultadoDaFerramenta> {
  const e = (entrada ?? {}) as Record<string, unknown>;
  switch (nome) {
    case "consultar_horarios": {
      const { regra, ocupados } = await regraEOcupados(ctx);
      const chave = typeof e.dia === "string" ? diaDaChave(e.dia) : null;
      const dia = chave ? horaDeParedeMinutos(chave, 0, regra.fuso) : ctx.agora;
      const livres = proximosHorarios(regra, dia, { agora: ctx.agora, ocupados, max: 6, maxPorDia: 3 });
      if (!livres.length) return { conteudo: JSON.stringify({ horarios: [], aviso: "Sem horário livre nos próximos 14 dias. Passe para uma pessoa da equipe." }) };
      return { conteudo: JSON.stringify({ horarios: livres.map((h) => ({ inicio: h.inicio.toISOString(), quando: frasePt(h.inicio, regra.fuso) })), duracao_min: regra.duracao_padrao_min }) };
    }
    case "agendar": {
      const inicio = new Date(String(e.inicio ?? ""));
      if (!Number.isFinite(inicio.getTime())) return { conteudo: JSON.stringify({ ok: false, erro: "inicio inválido: use um horário de consultar_horarios." }) };
      const { regra, ocupados } = await regraEOcupados(ctx);
      const fim = new Date(inicio.getTime() + regra.duracao_padrao_min * 60_000);
      const valido = validarHorario(regra, inicio, fim, ctx.agora, ocupados);
      if (!valido.ok) return { conteudo: JSON.stringify({ ok: false, erro: valido.mensagem }) };
      const { data: lead } = await ctx.admin.from("lead").select("nome").eq("id", ctx.leadId).maybeSingle();
      const titulo = (typeof e.titulo === "string" && e.titulo.trim() ? e.titulo.trim() : "Atendimento").slice(0, 60);
      const { data, error } = await ctx.admin
        .from("compromisso")
        .insert({ empresa_id: ctx.empresaId, lead_id: ctx.leadId, titulo: `${titulo} · ${(lead as { nome?: string } | null)?.nome ?? "WhatsApp"}`.slice(0, 120), inicio_em: inicio.toISOString(), fim_em: fim.toISOString(), observacoes: "Marcado pela IA no WhatsApp." })
        .select("id")
        .single();
      if (error) {
        const conflito = error.code === "23P01";
        return { conteudo: JSON.stringify({ ok: false, erro: conflito ? "Esse horário acabou de ser ocupado. Consulte de novo e ofereça outro." : "Não deu para marcar agora. Passe para uma pessoa da equipe." }) };
      }
      // a própria conversa já confirma: a confirmação automática deste compromisso não sai
      await ctx.admin.from("lembrete_whatsapp").update({ status: "pulado", motivo: "confirmado pela IA na conversa" }).eq("compromisso_id", (data as { id: string }).id).eq("tipo", "confirmacao");
      await avisar(ctx, "A IA marcou um horário pelo WhatsApp", `${frasePt(inicio, regra.fuso)} · ${(lead as { nome?: string } | null)?.nome ?? "contato"}`);
      return { conteudo: JSON.stringify({ ok: true, quando: frasePt(inicio, regra.fuso) }), agendou: true };
    }
    case "passar_para_humano": {
      const motivo = typeof e.motivo === "string" ? e.motivo.trim().slice(0, 300) : "sem motivo";
      await ctx.admin.from("lead").update({ ia_pausada_ate: new Date(ctx.agora.getTime() + 7 * 24 * 3_600_000).toISOString() }).eq("id", ctx.leadId);
      await avisar(ctx, "A IA passou uma conversa do WhatsApp para você", motivo);
      return { conteudo: JSON.stringify({ ok: true, aviso: "Uma pessoa da equipe vai assumir. Avise o contato com gentileza e não responda mais." }), passouParaHumano: true };
    }
    case "atualizar_lead": {
      const mudanca: Record<string, unknown> = {};
      if (typeof e.nome === "string" && e.nome.trim().length >= 2) mudanca.nome = e.nome.trim().slice(0, 120);
      if (typeof e.observacao === "string" && e.observacao.trim()) {
        const { data } = await ctx.admin.from("lead").select("observacoes").eq("id", ctx.leadId).maybeSingle();
        const antes = (data as { observacoes?: string | null } | null)?.observacoes ?? "";
        mudanca.observacoes = `${antes ? `${antes}\n` : ""}IA: ${e.observacao.trim()}`.slice(-4000);
      }
      if (Object.keys(mudanca).length) await ctx.admin.from("lead").update(mudanca).eq("id", ctx.leadId);
      return { conteudo: JSON.stringify({ ok: true }) };
    }
    default:
      return { conteudo: JSON.stringify({ ok: false, erro: `ferramenta desconhecida: ${nome}` }) };
  }
}
