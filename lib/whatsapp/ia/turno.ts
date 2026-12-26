import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FUSO_PADRAO, fusoValido } from "@/lib/agenda/fuso";
import { enviarAoLead } from "../enviar";
import type { ClienteUazapi } from "../uazapi";
import { executarFerramenta, FERRAMENTAS_DA_IA } from "./ferramentas";
import { emBaloes, montarHistorico, type MensagemDoHistorico } from "./historico";
import { custoEmDolar, ehModeloDaIa, somarUso, usoZero, type ModeloDaIa } from "./precos";
import { blocoDeAgora, promptBase } from "./prompt";

// Um turno da IA do WhatsApp (porte enxuto do motor nativo do Venttur, crm-interno-motor/server/lib/
// ia/nativa): relê a conversa, chama o modelo com as 4 ferramentas (até 4 voltas), confere de novo
// antes de mandar (mensagem nova do lead? alguém da equipe respondeu?) e manda em até 3 balões.
// Tetos: por turno e por dia (US$, ia_config); 5 falhas seguidas abrem o circuito por 5 min.

export interface DependenciasDaIa {
  admin: SupabaseClient;
  /** null = sem ANTHROPIC_API_KEY: a IA não responde. */
  anthropic: Anthropic | null;
  whatsapp: ClienteUazapi;
  agora?: () => Date;
  log?: (mensagem: string) => void;
}

export type ResultadoDoTurno = "respondeu" | "passou_para_humano" | "pulou" | "nada_a_responder" | "erro";

interface ConfigDaIa {
  empresa_id: string;
  ativa: boolean;
  nome: string;
  modelo: string;
  dados_da_empresa: string | null;
  horario: string | null;
  teto_dia_usd: number;
  teto_turno_usd: number;
  circuito_aberto_ate: string | null;
  falhas_seguidas: number;
}

const VOLTAS = 4;
const MENSAGEM_VELHA_MS = 2 * 60 * 60_000;

export async function lerConfigDaIa(admin: SupabaseClient): Promise<ConfigDaIa | null> {
  const { data } = await admin.from("ia_config").select("*").limit(1).maybeSingle();
  return (data as ConfigDaIa | null) ?? null;
}

/** Por que a IA não responde agora (null = pode). */
/** Por que a IA não responde ESTE lead (null = pode): sumiu, desligada neste contato (0012), pausada, fora do ativo ou sem telefone. */
export function motivoParaPularOLead(lead: { status: string; ia_pausada_ate: string | null; ia_desligada?: boolean | null; telefone_chave: string | null } | null, agora: Date): string | null {
  if (!lead) return "lead sumiu";
  if (lead.ia_desligada) return "desligada neste contato";
  if (lead.ia_pausada_ate && new Date(lead.ia_pausada_ate).getTime() > agora.getTime()) return "pausada neste lead";
  if (lead.status !== "ativo") return `lead ${lead.status}`;
  if (!lead.telefone_chave) return "sem telefone";
  return null;
}

export function motivoParaNaoResponder(config: ConfigDaIa | null, temChave: boolean, agora: Date): string | null {
  if (!config?.ativa) return "IA desligada";
  if (!temChave) return "sem a chave da Anthropic";
  if (config.circuito_aberto_ate && new Date(config.circuito_aberto_ate).getTime() > agora.getTime()) return "circuito aberto (falhas seguidas)";
  return null;
}

export async function responderConversa(deps: DependenciasDaIa, leadId: string, responderEm: string): Promise<{ resultado: ResultadoDoTurno; motivo?: string }> {
  const { admin } = deps;
  const agora = deps.agora?.() ?? new Date();
  const concluir = async () => {
    await admin.rpc("ia_concluir", { p_lead: leadId, p_responder_em: responderEm });
  };

  const config = await lerConfigDaIa(admin);
  const bloqueio = motivoParaNaoResponder(config, !!deps.anthropic, agora);
  if (bloqueio || !config || !deps.anthropic) {
    await concluir();
    return { resultado: "pulou", motivo: bloqueio ?? "IA indisponível" };
  }
  const { data: gasto } = await admin.rpc("ia_custo_do_dia", { p_empresa: config.empresa_id });
  if (Number(gasto ?? 0) >= Number(config.teto_dia_usd)) {
    await concluir();
    return { resultado: "pulou", motivo: "teto do dia" };
  }

  const { data: l } = await admin.from("lead").select("id, empresa_id, nome, status, ia_pausada_ate, ia_desligada, telefone_chave, responsavel_id").eq("id", leadId).maybeSingle();
  const lead = l as { id: string; empresa_id: string; nome: string; status: string; ia_pausada_ate: string | null; ia_desligada?: boolean | null; telefone_chave: string | null; responsavel_id: string | null } | null;
  const pular = motivoParaPularOLead(lead, agora);
  if (pular || !lead) {
    await concluir();
    return { resultado: "pulou", motivo: pular ?? "lead sumiu" };
  }
  const { data: canal } = await admin.from("whatsapp_canal").select("estado").limit(1).maybeSingle();
  if ((canal as { estado?: string } | null)?.estado !== "conectado") {
    await concluir();
    return { resultado: "pulou", motivo: "WhatsApp desconectado" };
  }

  const { data: linhas } = await admin.from("mensagem").select("direcao, tipo, texto, midia_nome, status, criado_em").eq("lead_id", leadId).order("criado_em", { ascending: false }).limit(30);
  const historico = ((linhas ?? []) as (MensagemDoHistorico & { criado_em: string })[]).reverse();
  const ultima = historico[historico.length - 1];
  if (!ultima || ultima.direcao !== "entrada") {
    await concluir();
    return { resultado: "nada_a_responder" };
  }
  if (agora.getTime() - new Date(ultima.criado_em).getTime() > MENSAGEM_VELHA_MS) {
    await concluir();
    return { resultado: "pulou", motivo: "mensagem com mais de 2 h" };
  }

  const modelo: ModeloDaIa = ehModeloDaIa(config.modelo) ? config.modelo : "claude-sonnet-5-5";
  const [{ data: empresa }, { data: regra }] = await Promise.all([
    admin.from("empresa").select("nome").eq("id", config.empresa_id).maybeSingle(),
    admin.from("regra_agenda").select("fuso").eq("empresa_id", config.empresa_id).is("responsavel_id", null).limit(1).maybeSingle(),
  ]);
  const fuso = fusoValido((regra as { fuso?: string } | null)?.fuso) ? (regra as { fuso: string }).fuso : FUSO_PADRAO;
  const sistema: Anthropic.TextBlockParam[] = [
    { type: "text", text: promptBase({ nomeDaIa: config.nome, empresa: (empresa as { nome?: string } | null)?.nome ?? "a empresa", dadosDaEmpresa: config.dados_da_empresa, horario: config.horario }), cache_control: { type: "ephemeral" } },
    { type: "text", text: blocoDeAgora(agora, fuso) },
  ];
  const mensagens = montarHistorico(historico);
  const { data: t } = await admin.from("ia_turno").insert({ empresa_id: config.empresa_id, lead_id: leadId, modelo, status: "pensando" }).select("id").single();
  const turnoId = (t as { id: string } | null)?.id ?? null;

  let uso = usoZero();
  const ferramentasUsadas: { nome: string; ok: boolean }[] = [];
  let passou = false;
  let respostaFinal: string | null = null;
  const fechar = async (status: string, motivo?: string) => {
    if (turnoId)
      await admin
        .from("ia_turno")
        .update({ status, motivo: motivo?.slice(0, 500) ?? null, tokens_entrada: uso.entrada, tokens_saida: uso.saida, cache_escrita: uso.cacheEscrita, cache_leitura: uso.cacheLeitura, custo_usd: Number(custoEmDolar(uso, modelo).toFixed(5)), ferramentas: ferramentasUsadas, terminado_em: new Date().toISOString() })
        .eq("id", turnoId);
  };

  try {
    for (let volta = 0; volta < VOLTAS; volta++) {
      const resposta = await deps.anthropic.messages.create(
        { model: modelo, max_tokens: 1024, system: sistema, messages: mensagens, tools: FERRAMENTAS_DA_IA, output_config: { effort: "medium" } },
        { timeout: 60_000, maxRetries: 1 },
      );
      uso = somarUso(uso, resposta.usage);
      if (custoEmDolar(uso, modelo) > Number(config.teto_turno_usd)) throw new Error("teto do turno");
      if (resposta.stop_reason === "tool_use") {
        mensagens.push({ role: "assistant", content: resposta.content });
        const resultados: Anthropic.ToolResultBlockParam[] = [];
        for (const bloco of resposta.content) {
          if (bloco.type !== "tool_use") continue;
          const r = await executarFerramenta(bloco.name, bloco.input, { admin, leadId, empresaId: config.empresa_id, agora, responsavelId: lead.responsavel_id });
          ferramentasUsadas.push({ nome: bloco.name, ok: !r.conteudo.includes('"ok":false') });
          if (r.passouParaHumano) passou = true;
          resultados.push({ type: "tool_result", tool_use_id: bloco.id, content: r.conteudo });
        }
        mensagens.push({ role: "user", content: resultados });
        continue;
      }
      if (resposta.stop_reason === "refusal") break;
      respostaFinal = resposta.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n\n")
        .trim();
      break;
    }

    // Antes de mandar: chegou mensagem nova (outro turno responde tudo junto) ou alguém da equipe assumiu?
    const { data: novas } = await admin.from("mensagem").select("id").eq("lead_id", leadId).eq("direcao", "entrada").gt("criado_em", ultima.criado_em).limit(1);
    if ((novas ?? []).length && !passou) {
      await fechar("pulou", "chegou mensagem nova durante a resposta");
      await concluir();
      return { resultado: "pulou", motivo: "mensagem nova" };
    }
    // a chave da IA (0012) desligada durante a resposta também segura o envio
    const { data: agoraLead } = await admin.from("lead").select("ia_pausada_ate, ia_desligada").eq("id", leadId).maybeSingle();
    const depois = agoraLead as { ia_pausada_ate: string | null; ia_desligada?: boolean | null } | null;
    if (!passou && (depois?.ia_desligada || (depois?.ia_pausada_ate && new Date(depois.ia_pausada_ate).getTime() > Date.now()))) {
      await fechar("pulou", "uma pessoa da equipe respondeu durante a resposta");
      await concluir();
      return { resultado: "pulou", motivo: "equipe assumiu" };
    }

    const baloes = respostaFinal ? emBaloes(respostaFinal) : [];
    for (const balao of baloes) {
      const r = await enviarAoLead(admin, deps.whatsapp, { leadId, texto: balao, autor: "ia", atrasoMs: Math.min(1200 + balao.length * 25, 5000) });
      if (!r.ok) throw new Error(`envio: ${r.erro}`);
    }
    await fechar(passou ? "passou_para_humano" : baloes.length ? "respondeu" : "pulou", baloes.length ? undefined : "sem texto para mandar");
    if (config.falhas_seguidas) await admin.from("ia_config").update({ falhas_seguidas: 0 }).eq("empresa_id", config.empresa_id);
    await concluir();
    return { resultado: passou ? "passou_para_humano" : baloes.length ? "respondeu" : "pulou" };
  } catch (e) {
    const motivo = e instanceof Error ? e.message : String(e);
    deps.log?.(`IA no lead ${leadId}: ${motivo}`);
    await fechar("erro", motivo);
    const falhas = config.falhas_seguidas + 1;
    await admin
      .from("ia_config")
      .update({ falhas_seguidas: falhas, ...(falhas >= 5 ? { circuito_aberto_ate: new Date(agora.getTime() + 5 * 60_000).toISOString(), falhas_seguidas: 0 } : {}) })
      .eq("empresa_id", config.empresa_id);
    await concluir();
    return { resultado: "erro", motivo };
  }
}
