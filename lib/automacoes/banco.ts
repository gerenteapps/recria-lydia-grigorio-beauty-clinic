// Automações: o acesso ao banco do motor, por trás de uma interface estreita.
// `criarBancoSupabase(admin)` é a implementação de verdade (service role, passa por
// cima da RLS); os testes usam `testes/banco-falso.ts` com a mesma interface.
// 23505 (já existe) é devolvido como resultado, não como erro.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { AutomacaoLinha, Controle, Descarte, Empresa, Etapa, EventoDaFila, Execucao, Funil, Lead, MotivoDoDescarte, PassoLog, Pessoa, StatusDaAutomacao } from "./tipos";
import { normalizarControle } from "./controle";

export interface NovaExecucao {
  empresa_id: string;
  automacao_id: string;
  versao: number;
  lead_id: string;
  evento_id: number | null;
  profundidade: number;
  status: "em_andamento";
  passo_atual: 0;
  proximo_em: string;
  contexto: Record<string, unknown>;
}

export interface NovoPasso {
  execucao_id: string;
  empresa_id: string;
  automacao_id: string;
  indice: number;
  tipo: string;
  tentativa: number;
  status: string;
  resultado?: Record<string, unknown> | null;
  erro_codigo?: string | null;
  erro?: string | null;
  erro_detalhe?: string | null;
  terminado_em?: string | null;
}

export interface NovaAtividade {
  empresa_id: string;
  titulo: string;
  descricao: string | null;
  status: "pendente";
  prioridade: number;
  vence_em: string;
  responsavel_id: string | null;
  lead_id: string;
  origem: "automacao";
  automacao_execucao_id: string;
  automacao_passo: number;
  criado_por: string | null;
}

export interface NovaNotificacao {
  empresa_id: string;
  usuario_id: string;
  tipo: string;
  titulo: string;
  corpo: string | null;
  link: string | null;
}

export interface MexerNoLead {
  empresaId: string;
  leadId: string;
  automacaoId: string;
  execucaoId: string;
  passo: number;
  profundidade: number;
  patch: Record<string, string | null>;
  esperado: Record<string, string | null>;
}

export interface ResultadoDeMexer {
  aplicado: boolean;
  motivo?: "lead_sumiu" | "mudou_no_meio" | "destino_invalido" | string;
}

export interface Banco {
  // controle e filas
  lerControle(): Promise<Controle | null>;
  marcarMotorVisto(em: string): Promise<void>;
  pegarEventos(limite: number): Promise<EventoDaFila[]>;
  pegarExecucoes(limite: number): Promise<Execucao[]>;
  varrerParados(limite: number): Promise<number>;
  fecharEvento(id: number, lockedUntil: string | null, campos: Record<string, unknown>): Promise<void>;
  ignorarEventosVelhos(corte: string, agora: string): Promise<void>;

  // leituras
  automacoesAtivas(empresaId: string, filtro: { tipos?: string[]; id?: string }): Promise<AutomacaoLinha[]>;
  automacao(empresaId: string, id: string): Promise<AutomacaoLinha | null>;
  definicaoDaVersao(automacaoId: string, versao: number): Promise<unknown | null>;
  lead(empresaId: string, leadId: string): Promise<Lead | null>;
  etapas(empresaId: string, ids: (string | null | undefined)[]): Promise<Map<string, Etapa>>;
  funis(empresaId: string, ids: (string | null | undefined)[]): Promise<Map<string, Funil>>;
  usuarios(empresaId: string, ids: (string | null | undefined)[]): Promise<Map<string, Pessoa>>;
  empresa(empresaId: string): Promise<Empresa | null>;

  // execuções e passos
  descartar(d: { empresa_id: string; automacao_id: string; lead_id: string; evento_id: number | null; motivo: MotivoDoDescarte; detalhe: Record<string, unknown> | null }): Promise<void>;
  criarExecucao(linha: NovaExecucao): Promise<"criada" | "duplicada">;
  execucaoDoEvento(automacaoId: string, eventoId: number): Promise<boolean>;
  cancelarExecucoesAtivas(automacaoId: string, leadId: string, motivo: string, agora: string): Promise<void>;
  contarExecucoes(filtro: { leadId?: string; automacaoId?: string; desde: string }): Promise<number>;
  gravarExecucao(id: string, lockedUntil: string | null, campos: Record<string, unknown>): Promise<boolean>;
  passosDaExecucao(execucaoId: string, indice: number): Promise<PassoLog[]>;
  inserirPasso(linha: NovoPasso): Promise<number | null>;
  atualizarPasso(id: number, campos: Record<string, unknown>): Promise<void>;
  atualizarPassosEsperando(execucaoId: string, indice: number, campos: Record<string, unknown>): Promise<void>;
  execucoesTerminadasDesde(desde: string): Promise<{ automacao_id: string; empresa_id: string; status: string }[]>;
  descartesDesde(motivo: MotivoDoDescarte, desde: string): Promise<{ automacao_id: string; empresa_id: string }[]>;
  descartesDaAutomacao(automacaoId: string, limite: number): Promise<Descarte[]>;

  // efeitos das ações
  mudarStatusAutomacao(empresaId: string, id: string, status: StatusDaAutomacao, motivo: string | null): Promise<boolean>;
  notificar(linhas: NovaNotificacao[]): Promise<number>;
  criarAtividade(linha: NovaAtividade): Promise<{ id: string | null; duplicada: boolean }>;
  atividadeDaExecucao(execucaoId: string, passo: number): Promise<string | null>;
  mexerNoLead(p: MexerNoLead): Promise<ResultadoDeMexer>;
  /** WhatsApp do CRM (0010): manda pelo número da empresa, com os limites por número. Opcional: os dublês dos testes não têm. */
  enviarWhatsapp?(p: { empresaId: string; leadId: string; texto: string }): Promise<ResultadoDoWhatsapp>;
}

export type ResultadoDoWhatsapp = { ok: true; mensagemId: string } | { ok: false; codigo: string; transitorio: boolean; pular: boolean; detalhe: string | null };

/** Limites das mensagens automáticas por número (como no Venttur): 30 por hora e 200 por dia. */
export const LIMITES_DO_WHATSAPP = { porHora: 30, porDia: 200 } as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idsValidos = (ids: (string | null | undefined)[]): string[] => [...new Set(ids.filter((x): x is string => typeof x === "string" && UUID.test(x)))];

class ErroDoBanco extends Error {
  code: string | null;
  status: number | null;
  constructor(rotulo: string, e: { code?: string | null; message?: string; details?: string | null; hint?: string | null } | null, status: number | null = null) {
    // Nunca o corpo da resposta na mensagem (pode trazer a linha do lead).
    super(`${rotulo}: ${e?.code ?? "erro"}`);
    this.name = "ErroDoBanco";
    this.code = e?.code ?? null;
    this.status = status;
  }
}

const COLUNAS_DO_LEAD = "id, empresa_id, nome, telefone, email, funil_id, etapa_id, responsavel_id, origem, status, valor_estimado_centavos, etiquetas, etapa_desde, criado_em";
const COLUNAS_DA_AUTOMACAO = "id, empresa_id, nome, descricao, status, status_motivo, versao, criado_por, gatilho_tipo, definicao, ativada_em, criado_em, atualizado_em, excluida_em";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Cliente = SupabaseClient<any, any, any>;

/** O banco de verdade: supabase-js com a chave secreta (lib/supabase/admin.ts). Memória de 60 s para etapas, funis, pessoas, empresa e versões. */
export function criarBancoSupabase(admin: Cliente, { agora = () => new Date(), ttlMs = 60_000 }: { agora?: () => Date; ttlMs?: number } = {}): Banco {
  const memoria = new Map<string, { valor: unknown; em: number }>();
  const lembrar = <T>(chave: string, valor: T): T => {
    memoria.set(chave, { valor, em: agora().getTime() });
    if (memoria.size > 5000) memoria.delete(memoria.keys().next().value as string);
    return valor;
  };
  const daMemoria = <T>(chave: string): T | undefined => {
    const g = memoria.get(chave);
    if (!g || agora().getTime() - g.em >= ttlMs) return undefined;
    return g.valor as T;
  };

  const falhou = (rotulo: string, r: { error: { code?: string | null; message?: string; details?: string | null; hint?: string | null } | null; status?: number }) => {
    if (r.error) throw new ErroDoBanco(rotulo, r.error, r.status ?? null);
  };

  async function porIds<T extends { id: string }>(prefixo: string, ids: (string | null | undefined)[], buscar: (faltam: string[]) => Promise<T[]>): Promise<Map<string, T>> {
    const mapa = new Map<string, T>();
    const faltam: string[] = [];
    for (const id of idsValidos(ids)) {
      const v = daMemoria<T | null>(`${prefixo}:${id}`);
      if (v !== undefined) {
        if (v) mapa.set(id, v);
      } else faltam.push(id);
    }
    if (faltam.length) {
      const achados = new Map((await buscar(faltam)).map((x) => [x.id, x]));
      for (const id of faltam) {
        const v = achados.get(id) ?? null;
        lembrar(`${prefixo}:${id}`, v);
        if (v) mapa.set(id, v);
      }
    }
    return mapa;
  }

  return {
    async lerControle() {
      const r = await admin.from("automacao_controle").select("modo, captura_ligada, motor_visto_em").limit(1).maybeSingle();
      // Antes da migration a tabela não existe (PGRST205 / 42P01): o motor fica parado, sem erro a cada rodada.
      if (r.error && (r.error.code === "PGRST205" || r.error.code === "42P01" || r.status === 404)) return null;
      falhou("automacao_controle", r);
      return normalizarControle(r.data as Record<string, unknown> | null);
    },
    async marcarMotorVisto(em) {
      await admin.from("automacao_controle").update({ motor_visto_em: em }).eq("id", true);
    },
    async pegarEventos(limite) {
      const r = await admin.rpc("automacao_pegar_eventos", { p_limite: limite });
      falhou("automacao_pegar_eventos", r);
      const lista = (Array.isArray(r.data) ? r.data : []) as EventoDaFila[];
      return [...lista].sort((a, b) => Number(a.id) - Number(b.id));
    },
    async pegarExecucoes(limite) {
      const r = await admin.rpc("automacao_pegar_execucoes", { p_limite: limite });
      falhou("automacao_pegar_execucoes", r);
      return (Array.isArray(r.data) ? r.data : []) as Execucao[];
    },
    async varrerParados(limite) {
      const r = await admin.rpc("automacao_varrer_parados", { p_limite: limite });
      falhou("automacao_varrer_parados", r);
      return Number(r.data) || 0;
    },
    async fecharEvento(id, lockedUntil, campos) {
      let q = admin.from("automacao_evento").update(campos).eq("id", id);
      q = lockedUntil === null ? q.is("locked_until", null) : q.eq("locked_until", lockedUntil);
      falhou("automacao_evento", await q);
    },
    async ignorarEventosVelhos(corte, agoraIso) {
      await admin.from("automacao_evento").update({ status: "ignorado", erro: "atrasado", processado_em: agoraIso, locked_until: null }).eq("status", "pendente").lt("ocorrido_em", corte);
    },

    async automacoesAtivas(empresaId, filtro) {
      let q = admin.from("automacao").select(COLUNAS_DA_AUTOMACAO).eq("empresa_id", empresaId).eq("status", "ativa").is("excluida_em", null);
      if (filtro.id) q = q.eq("id", filtro.id);
      if (filtro.tipos) q = q.in("gatilho_tipo", filtro.tipos);
      const r = await q;
      falhou("automacao", r);
      return (r.data ?? []) as unknown as AutomacaoLinha[];
    },
    async automacao(empresaId, id) {
      const r = await admin.from("automacao").select(COLUNAS_DA_AUTOMACAO).eq("empresa_id", empresaId).eq("id", id).maybeSingle();
      falhou("automacao", r);
      return (r.data as unknown as AutomacaoLinha | null) ?? null;
    },
    async definicaoDaVersao(automacaoId, versao) {
      const chave = `versao:${automacaoId}:${versao}`;
      const guardada = daMemoria<unknown>(chave);
      if (guardada !== undefined) return guardada;
      const r = await admin.from("automacao_versao").select("definicao").eq("automacao_id", automacaoId).eq("versao", versao).maybeSingle();
      falhou("automacao_versao", r);
      return lembrar(chave, (r.data as { definicao: unknown } | null)?.definicao ?? null);
    },
    async lead(empresaId, leadId) {
      const r = await admin.from("lead").select(COLUNAS_DO_LEAD).eq("empresa_id", empresaId).eq("id", leadId).maybeSingle();
      falhou("lead", r);
      return (r.data as unknown as Lead | null) ?? null;
    },
    etapas(empresaId, ids) {
      return porIds<Etapa>(`etapa:${empresaId}`, ids, async (faltam) => {
        const r = await admin.from("etapa").select("id, funil_id, nome, posicao, tipo").eq("empresa_id", empresaId).in("id", faltam);
        falhou("etapa", r);
        return (r.data ?? []) as unknown as Etapa[];
      });
    },
    funis(empresaId, ids) {
      return porIds<Funil>(`funil:${empresaId}`, ids, async (faltam) => {
        const r = await admin.from("funil").select("id, nome").eq("empresa_id", empresaId).in("id", faltam);
        falhou("funil", r);
        return (r.data ?? []) as unknown as Funil[];
      });
    },
    usuarios(empresaId, ids) {
      return porIds<Pessoa>(`usuario:${empresaId}`, ids, async (faltam) => {
        const r = await admin.from("usuario").select("id, nome, email, papel, ativo").eq("empresa_id", empresaId).in("id", faltam);
        falhou("usuario", r);
        return (r.data ?? []) as unknown as Pessoa[];
      });
    },
    async empresa(empresaId) {
      const chave = `empresa:${empresaId}`;
      const guardada = daMemoria<Empresa | null>(chave);
      if (guardada !== undefined) return guardada;
      const r = await admin.from("empresa").select("id, nome, dono_id").eq("id", empresaId).maybeSingle();
      falhou("empresa", r);
      return lembrar(chave, (r.data as unknown as Empresa | null) ?? null);
    },

    async descartar(d) {
      await admin.from("automacao_descarte").insert(d);
    },
    async criarExecucao(linha) {
      const r = await admin.from("automacao_execucao").insert(linha);
      if (r.error?.code === "23505") return "duplicada";
      falhou("automacao_execucao", r);
      return "criada";
    },
    async execucaoDoEvento(automacaoId, eventoId) {
      const r = await admin.from("automacao_execucao").select("id").eq("automacao_id", automacaoId).eq("evento_id", eventoId).limit(1);
      falhou("automacao_execucao", r);
      return (r.data?.length ?? 0) > 0;
    },
    async cancelarExecucoesAtivas(automacaoId, leadId, motivo, agoraIso) {
      falhou(
        "automacao_execucao",
        await admin
          .from("automacao_execucao")
          .update({ status: "cancelada", motivo, terminada_em: agoraIso, atualizada_em: agoraIso, locked_until: null })
          .eq("automacao_id", automacaoId)
          .eq("lead_id", leadId)
          .in("status", ["em_andamento", "esperando"]),
      );
    },
    async contarExecucoes({ leadId, automacaoId, desde }) {
      let q = admin.from("automacao_execucao").select("id", { count: "exact", head: true }).gte("iniciada_em", desde);
      if (leadId) q = q.eq("lead_id", leadId);
      if (automacaoId) q = q.eq("automacao_id", automacaoId);
      const r = await q;
      falhou("automacao_execucao", r);
      return r.count ?? 0;
    },
    async gravarExecucao(id, lockedUntil, campos) {
      let q = admin.from("automacao_execucao").update(campos).eq("id", id);
      q = lockedUntil === null ? q.is("locked_until", null) : q.eq("locked_until", lockedUntil);
      const r = await q.select("id");
      falhou("automacao_execucao", r);
      return (r.data?.length ?? 0) > 0;
    },
    async passosDaExecucao(execucaoId, indice) {
      const r = await admin.from("automacao_execucao_passo").select("id, execucao_id, indice, tipo, tentativa, status, resultado, erro_codigo, erro, erro_detalhe, iniciado_em, terminado_em").eq("execucao_id", execucaoId).eq("indice", indice).order("tentativa", { ascending: true });
      falhou("automacao_execucao_passo", r);
      return (r.data ?? []) as unknown as PassoLog[];
    },
    async inserirPasso(linha) {
      const r = await admin.from("automacao_execucao_passo").insert(linha).select("id").single();
      if (r.error?.code === "23505") return null;
      falhou("automacao_execucao_passo", r);
      return Number((r.data as { id: number } | null)?.id) || null;
    },
    async atualizarPasso(id, campos) {
      falhou("automacao_execucao_passo", await admin.from("automacao_execucao_passo").update(campos).eq("id", id));
    },
    async atualizarPassosEsperando(execucaoId, indice, campos) {
      await admin.from("automacao_execucao_passo").update(campos).eq("execucao_id", execucaoId).eq("indice", indice).eq("status", "esperando");
    },
    async execucoesTerminadasDesde(desde) {
      const r = await admin.from("automacao_execucao").select("automacao_id, empresa_id, status").gte("terminada_em", desde).in("status", ["concluida", "falhou", "simulada"]).limit(20000);
      return (r.data ?? []) as { automacao_id: string; empresa_id: string; status: string }[];
    },
    async descartesDesde(motivo, desde) {
      const r = await admin.from("automacao_descarte").select("automacao_id, empresa_id").eq("motivo", motivo).gte("criado_em", desde).limit(20000);
      return (r.data ?? []) as { automacao_id: string; empresa_id: string }[];
    },
    async descartesDaAutomacao(automacaoId, limite) {
      const r = await admin.from("automacao_descarte").select("id, automacao_id, lead_id, evento_id, motivo, detalhe, criado_em").eq("automacao_id", automacaoId).order("criado_em", { ascending: false }).limit(limite);
      return (r.data ?? []) as unknown as Descarte[];
    },

    async mudarStatusAutomacao(empresaId, id, status, motivo) {
      const r = await admin.rpc("automacao_mudar_status", { p_empresa_id: empresaId, p_id: id, p_usuario_id: null, p_status: status, p_motivo: motivo });
      falhou("automacao_mudar_status", r);
      return (r.data as { ok?: boolean } | null)?.ok === true;
    },
    async notificar(linhas) {
      if (linhas.length === 0) return 0;
      const r = await admin.from("notificacao").insert(linhas).select("id");
      falhou("notificacao", r);
      return r.data?.length ?? 0;
    },
    async criarAtividade(linha) {
      const r = await admin.from("atividade").insert(linha).select("id").single();
      if (r.error?.code === "23505") return { id: null, duplicada: true };
      falhou("atividade", r);
      return { id: (r.data as { id: string } | null)?.id ?? null, duplicada: false };
    },
    async atividadeDaExecucao(execucaoId, passo) {
      const r = await admin.from("atividade").select("id").eq("automacao_execucao_id", execucaoId).eq("automacao_passo", passo).limit(1).maybeSingle();
      return (r.data as { id: string } | null)?.id ?? null;
    },
    async mexerNoLead(p) {
      const r = await admin.rpc("automacao_mexer_no_lead", {
        p_empresa_id: p.empresaId,
        p_lead_id: p.leadId,
        p_automacao_id: p.automacaoId,
        p_execucao_id: p.execucaoId,
        p_passo: p.passo,
        p_profundidade: p.profundidade,
        p_patch: p.patch,
        p_esperado: p.esperado,
      });
      falhou("automacao_mexer_no_lead", r);
      const res = (Array.isArray(r.data) ? r.data[0] : r.data) as ResultadoDeMexer | null;
      return res ?? { aplicado: false, motivo: "resposta inesperada" };
    },
    async enviarWhatsapp({ empresaId, leadId, texto }) {
      const [{ clienteDoWhatsapp }, { enviarAoLead }] = await Promise.all([import("@/lib/whatsapp/servidor"), import("@/lib/whatsapp/enviar")]);
      const whatsapp = clienteDoWhatsapp();
      if (!whatsapp) return { ok: false, codigo: "SEM_WHATSAPP", transitorio: false, pular: false, detalhe: "UAZAPI_URL/UAZAPI_INSTANCIA_TOKEN ausentes" };
      const { data: canal } = await admin.from("whatsapp_canal").select("estado").eq("empresa_id", empresaId).maybeSingle();
      if ((canal as { estado?: string } | null)?.estado !== "conectado") return { ok: false, codigo: "SEM_WHATSAPP", transitorio: true, pular: false, detalhe: "número desconectado" };
      const desde = (ms: number) => new Date(agora().getTime() - ms).toISOString();
      const contar = (ms: number) => admin.from("mensagem").select("id", { count: "exact", head: true }).eq("empresa_id", empresaId).eq("autor", "automacao").gte("criado_em", desde(ms));
      const [hora, dia] = await Promise.all([contar(3_600_000), contar(24 * 3_600_000)]);
      if ((hora.count ?? 0) >= LIMITES_DO_WHATSAPP.porHora || (dia.count ?? 0) >= LIMITES_DO_WHATSAPP.porDia) {
        return { ok: false, codigo: "LIMITE_DO_WHATSAPP", transitorio: true, pular: false, detalhe: `${hora.count ?? 0} na última hora, ${dia.count ?? 0} no dia` };
      }
      const r = await enviarAoLead(admin, whatsapp, { leadId, texto, autor: "automacao", respeitarOptout: true });
      if (r.ok) return { ok: true, mensagemId: r.mensagemId };
      if (/não tem telefone/.test(r.erro)) return { ok: false, codigo: "LEAD_SEM_TELEFONE", transitorio: false, pular: true, detalhe: null };
      if (/pediu para não receber/.test(r.erro)) return { ok: false, codigo: "LEAD_NAO_QUER_MENSAGENS", transitorio: false, pular: true, detalhe: null };
      // sem resposta da UAZAPI não dá para saber se saiu: não tenta de novo (mensagem dobrada)
      return { ok: false, codigo: "WHATSAPP_FALHOU", transitorio: !/demorou demais/.test(r.erro), pular: false, detalhe: r.erro };
    },
  };
}
