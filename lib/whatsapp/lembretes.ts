import type { SupabaseClient } from "@supabase/supabase-js";
import { FUSO_PADRAO, formatarDataCurta, formatarHora, fusoValido } from "@/lib/agenda/fuso";
import { enviarAoLead } from "./enviar";
import type { ClienteUazapi } from "./uazapi";

// O lembrete da consulta ao paciente (E6): confirmação na hora, 24 h e 2 h antes. O gatilho do
// compromisso agenda e remarca (0010); aqui o cron (via /api/tarefas/whatsapp) pega os vencidos,
// confere se ainda faz sentido e manda pelo número da empresa, como "automação" na conversa.

export type TipoDoLembrete = "confirmacao" | "24h" | "2h";

export interface ConfigDosLembretes {
  confirmacao_ativa: boolean;
  lembrete_24h_ativo: boolean;
  lembrete_2h_ativo: boolean;
  texto_confirmacao: string;
  texto_24h: string;
  texto_2h: string;
}

interface LembretePego {
  id: string;
  tipo: TipoDoLembrete;
  enviar_em: string;
  tentativas: number;
  inicio_em: string;
  status_do_compromisso: string;
  lead_id: string | null;
  lead_nome: string | null;
  telefone_chave: string | null;
  whatsapp_optout: boolean | null;
  empresa_nome: string;
}

const TENTATIVAS = 3;

/** "Maria Clara Souza" → "Maria"; vazio → "tudo bem". */
function primeiroNome(nome: string | null | undefined): string {
  const n = (nome ?? "").trim();
  if (!n || /^\+?\d[\d\s()-]*$/.test(n)) return "";
  return n.split(/\s+/)[0]!;
}

/** Troca {{nome}}, {{data}}, {{hora}} e {{empresa}}; sem nome, "Oi, {{nome}}!" vira "Oi!". */
export function montarTextoDoLembrete(modelo: string, dados: { nome: string | null; inicio: Date; empresa: string; fuso?: string }): string {
  const fuso = fusoValido(dados.fuso) ? dados.fuso : FUSO_PADRAO;
  const nome = primeiroNome(dados.nome);
  let texto = modelo;
  if (!nome) texto = texto.replace(/,\s*\{\{\s*nome\s*\}\}/gi, "").replace(/\{\{\s*nome\s*\}\}\s*,?\s*/gi, "");
  return texto
    .replace(/\{\{\s*nome\s*\}\}/gi, nome)
    .replace(/\{\{\s*data\s*\}\}/gi, formatarDataCurta(dados.inicio, fuso))
    .replace(/\{\{\s*hora\s*\}\}/gi, formatarHora(dados.inicio, fuso))
    .replace(/\{\{\s*empresa\s*\}\}/gi, dados.empresa)
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Por que não mandar agora (null = manda). "esperar" = tenta no próximo minuto. */
export function motivoParaNaoMandar(l: LembretePego, config: ConfigDosLembretes, conectado: boolean, agora: Date): { motivo: string; esperar?: boolean } | null {
  const inicio = new Date(l.inicio_em).getTime();
  const vencido = agora.getTime() - new Date(l.enviar_em).getTime();
  if (!["agendado", "confirmado"].includes(l.status_do_compromisso)) return { motivo: "compromisso encerrado" };
  if (inicio <= agora.getTime()) return { motivo: "o horário já passou" };
  if (l.tipo === "confirmacao" && vencido > 60 * 60_000) return { motivo: "confirmação atrasada (mais de 1 h)" };
  if (!l.lead_id || !l.telefone_chave) return { motivo: "lead sem telefone" };
  if (l.whatsapp_optout) return { motivo: "o lead pediu para não receber mensagens automáticas" };
  const ativo = l.tipo === "confirmacao" ? config.confirmacao_ativa : l.tipo === "24h" ? config.lembrete_24h_ativo : config.lembrete_2h_ativo;
  if (!ativo) return { motivo: "lembrete desligado em Configurações › WhatsApp" };
  if (!conectado) return { motivo: "WhatsApp desconectado", esperar: true };
  return null;
}

export async function enviarLembretesDoWhatsapp(
  admin: SupabaseClient,
  cliente: ClienteUazapi,
  opcoes: { agora?: Date; limite?: number } = {},
): Promise<{ enviados: number; pulados: number; falhas: number; esperando: number }> {
  const agora = opcoes.agora ?? new Date();
  const resumo = { enviados: 0, pulados: 0, falhas: 0, esperando: 0 };
  const { data: pegos, error } = await admin.rpc("whatsapp_reivindicar_lembretes", { p_limite: opcoes.limite ?? 20 });
  if (error || !pegos?.length) return resumo;
  const [{ data: cfg }, { data: canal }, { data: regra }] = await Promise.all([
    admin.from("whatsapp_lembretes").select("confirmacao_ativa, lembrete_24h_ativo, lembrete_2h_ativo, texto_confirmacao, texto_24h, texto_2h").limit(1).maybeSingle(),
    admin.from("whatsapp_canal").select("estado").limit(1).maybeSingle(),
    admin.from("regra_agenda").select("fuso").is("responsavel_id", null).limit(1).maybeSingle(),
  ]);
  const config = cfg as ConfigDosLembretes | null;
  if (!config) return resumo;
  const conectado = (canal as { estado?: string } | null)?.estado === "conectado";
  const fuso = (regra as { fuso?: string } | null)?.fuso;

  for (const l of pegos as LembretePego[]) {
    const motivo = motivoParaNaoMandar(l, config, conectado, agora);
    if (motivo?.esperar) {
      await admin.from("lembrete_whatsapp").update({ posse_ate: null, motivo: motivo.motivo }).eq("id", l.id);
      resumo.esperando++;
      continue;
    }
    if (motivo) {
      await admin.from("lembrete_whatsapp").update({ status: "pulado", motivo: motivo.motivo, posse_ate: null }).eq("id", l.id);
      resumo.pulados++;
      continue;
    }
    const modelo = l.tipo === "confirmacao" ? config.texto_confirmacao : l.tipo === "24h" ? config.texto_24h : config.texto_2h;
    const texto = montarTextoDoLembrete(modelo, { nome: l.lead_nome, inicio: new Date(l.inicio_em), empresa: l.empresa_nome, fuso });
    const r = await enviarAoLead(admin, cliente, { leadId: l.lead_id!, texto, autor: "automacao", respeitarOptout: true });
    if (r.ok) {
      await admin.from("lembrete_whatsapp").update({ status: "enviado", enviado_em: new Date().toISOString(), mensagem_id: r.mensagemId, posse_ate: null, motivo: null }).eq("id", l.id);
      resumo.enviados++;
    } else if (l.tentativas >= TENTATIVAS) {
      await admin.from("lembrete_whatsapp").update({ status: "falhou", motivo: r.erro.slice(0, 300), mensagem_id: r.mensagemId, posse_ate: null }).eq("id", l.id);
      resumo.falhas++;
    } else {
      await admin.from("lembrete_whatsapp").update({ posse_ate: null, motivo: r.erro.slice(0, 300) }).eq("id", l.id);
      resumo.esperando++;
    }
  }
  return resumo;
}
