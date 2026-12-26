import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { variavel } from "@/lib/seguranca/comum";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { configDoWhatsapp } from "./config";
import { aoChegarMensagemDoLead } from "./ia/fila";
import type { DependenciasDaIa } from "./ia/turno";
import { atualizarContatoDoLead } from "./contato";
import { guardarMidiaDaMensagem } from "./midia";
import type { DependenciasDoWebhook } from "./receber";
import { atualizarEstadoDoCanal } from "./saude";
import { criarClienteUazapi, type ClienteUazapi } from "./uazapi";

// A ligação do WhatsApp com o servidor: o cliente da UAZAPI (UAZAPI_URL + UAZAPI_INSTANCIA_TOKEN), o
// da Anthropic (ANTHROPIC_API_KEY, a chave do criador; sem ela a IA fica desligada) e as dependências
// do webhook e da IA com o cliente admin do Supabase.

export function clienteDoWhatsapp(): ClienteUazapi | null {
  const config = configDoWhatsapp();
  return config ? criarClienteUazapi(config) : null;
}

export function clienteDaAnthropic(): Anthropic | null {
  const chave = variavel("ANTHROPIC_API_KEY");
  return chave ? new Anthropic({ apiKey: chave }) : null;
}

export function dependenciasDaIa(admin: SupabaseClient, whatsapp: ClienteUazapi): DependenciasDaIa {
  return { admin, anthropic: clienteDaAnthropic(), whatsapp, log: (m) => console.warn(`[whatsapp:ia] ${m}`) };
}

export function dependenciasDoWebhook(agendar: (tarefa: () => Promise<void>) => void): DependenciasDoWebhook {
  const config = configDoWhatsapp();
  let admin: SupabaseClient | null = null;
  const pegarAdmin = () => (admin ??= criarClienteAdmin());
  const whatsapp = config ? criarClienteUazapi(config) : null;
  return {
    token: config?.token ?? null,
    async registrar(m) {
      const { data, error } = await pegarAdmin().rpc("whatsapp_registrar", {
        p_telefone: m.telefone,
        p_nome: m.nome,
        p_direcao: m.direcao,
        p_tipo: m.tipoDaMensagem,
        p_texto: m.texto,
        p_id_externo: m.idExterno,
        p_enviada_em: m.enviadaEm,
        p_tem_midia: m.temMidia,
        p_midia_nome: m.nomeDoArquivo,
      });
      if (error) throw new Error(`whatsapp_registrar: ${error.code ?? ""} ${error.message}`);
      const r = (Array.isArray(data) ? data[0] : data) as { lead_id: string; mensagem_id: string; lead_novo: boolean; repetida: boolean };
      return { leadId: r.lead_id, mensagemId: r.mensagem_id, leadNovo: r.lead_novo, repetida: r.repetida };
    },
    async atualizarStatus(ids, status) {
      const { data, error } = await pegarAdmin().rpc("whatsapp_atualizar_status", { p_ids: ids, p_status: status });
      if (error) throw new Error(`whatsapp_atualizar_status: ${error.message}`);
      return Number(data ?? 0);
    },
    async atualizarConexao(estado) {
      await atualizarEstadoDoCanal(pegarAdmin(), estado);
    },
    agendar,
    async guardarMidia(mensagemId) {
      if (whatsapp) await guardarMidiaDaMensagem(pegarAdmin(), whatsapp, mensagemId);
    },
    async aoReceberDoLead(leadId) {
      if (whatsapp) await aoChegarMensagemDoLead(dependenciasDaIa(pegarAdmin(), whatsapp), leadId);
    },
    async aoCriarLead(leadId) {
      if (whatsapp) await atualizarContatoDoLead(pegarAdmin(), whatsapp, leadId, { forcar: true });
    },
    log: (m) => console.warn(`[whatsapp:webhook] ${m}`),
  };
}
