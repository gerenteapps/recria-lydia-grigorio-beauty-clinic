// Só para os testes das automações: a interface Banco em memória, com os mesmos
// índices únicos do 0005 (23505 vira "duplicada"/null) e o lease das filas por tempo.

import type { Banco, NovaAtividade, NovaExecucao, NovaNotificacao, NovoPasso } from "../banco";
import type { AutomacaoLinha, Controle, Descarte, Empresa, Etapa, EventoDaFila, Execucao, Funil, Lead, PassoLog, Pessoa } from "../tipos";

export interface Tabelas {
  controle: Controle | null;
  automacoes: AutomacaoLinha[];
  versoes: { automacao_id: string; versao: number; definicao: unknown }[];
  eventos: EventoDaFila[];
  execucoes: Execucao[];
  passos: PassoLog[];
  descartes: (Descarte & { empresa_id: string })[];
  leads: Lead[];
  etapas: (Etapa & { empresa_id: string })[];
  funis: (Funil & { empresa_id: string })[];
  usuarios: (Pessoa & { empresa_id: string })[];
  empresas: Empresa[];
  notificacoes: (NovaNotificacao & { id: string })[];
  atividades: (NovaAtividade & { id: string })[];
  mexidas: Record<string, unknown>[];
}

export function criarBancoFalso(inicial: Partial<Tabelas> = {}, { agora = () => new Date() }: { agora?: () => Date } = {}) {
  const t: Tabelas = {
    controle: { modo: "real", captura_ligada: true, motor_visto_em: null },
    automacoes: [],
    versoes: [],
    eventos: [],
    execucoes: [],
    passos: [],
    descartes: [],
    leads: [],
    etapas: [],
    funis: [],
    usuarios: [],
    empresas: [],
    notificacoes: [],
    atividades: [],
    mexidas: [],
    ...structuredClone(inicial),
  };
  let seq = 1000;
  const uuid = () => `00000000-0000-4000-8000-${String(seq++).padStart(12, "0")}`;
  const iso = () => agora().toISOString();
  const ativa = (x: Execucao) => x.status === "em_andamento" || x.status === "esperando";

  /** Simula uma queda: a próxima escrita com este token falha. */
  const chamadas: string[] = [];

  const banco: Banco = {
    async lerControle() {
      chamadas.push("lerControle");
      return t.controle;
    },
    async marcarMotorVisto(em) {
      if (t.controle) t.controle.motor_visto_em = em;
    },
    async pegarEventos(limite) {
      const agoraMs = agora().getTime();
      const porLead = new Map<string, EventoDaFila>();
      for (const e of [...t.eventos].sort((a, b) => a.id - b.id)) {
        if (!["pendente", "processando"].includes(e.status)) continue;
        if (!porLead.has(e.lead_id)) porLead.set(e.lead_id, e);
      }
      const pegos = [...porLead.values()]
        .filter((e) => (e.status === "pendente" && Date.parse(e.disponivel_em) <= agoraMs) || (e.status === "processando" && (!e.locked_until || Date.parse(e.locked_until) < agoraMs)))
        .slice(0, limite);
      for (const e of pegos) {
        e.status = "processando";
        e.tentativas += 1;
        e.locked_until = new Date(agoraMs + 120_000).toISOString();
      }
      return pegos.map((e) => ({ ...e }));
    },
    async pegarExecucoes(limite) {
      const agoraMs = agora().getTime();
      const porLead = new Map<string, Execucao>();
      const vencidas = t.execucoes
        .filter((x) => {
          const a = t.automacoes.find((r) => r.id === x.automacao_id);
          return ativa(x) && Date.parse(x.proximo_em) <= agoraMs && (!x.locked_until || Date.parse(x.locked_until) < agoraMs) && a?.status === "ativa" && !a.excluida_em;
        })
        .sort((a, b) => Date.parse(a.proximo_em) - Date.parse(b.proximo_em));
      for (const x of vencidas) if (!porLead.has(x.lead_id)) porLead.set(x.lead_id, x);
      const pegas = [...porLead.values()].slice(0, limite);
      for (const x of pegas) x.locked_until = new Date(agoraMs + 120_000).toISOString();
      return pegas.map((x) => ({ ...x, contexto: structuredClone(x.contexto) }));
    },
    async varrerParados() {
      return 0;
    },
    async fecharEvento(id, lockedUntil, campos) {
      const e = t.eventos.find((x) => x.id === id && x.locked_until === lockedUntil);
      if (e) Object.assign(e, campos);
    },
    async ignorarEventosVelhos(corte, agoraIso) {
      for (const e of t.eventos) if (e.status === "pendente" && Date.parse(e.ocorrido_em) < Date.parse(corte)) Object.assign(e, { status: "ignorado", erro: "atrasado", processado_em: agoraIso, locked_until: null });
    },

    async automacoesAtivas(empresaId, filtro) {
      return t.automacoes.filter((a) => a.empresa_id === empresaId && a.status === "ativa" && !a.excluida_em && (!filtro.id || a.id === filtro.id) && (!filtro.tipos || (a.gatilho_tipo && filtro.tipos.includes(a.gatilho_tipo)))).map((a) => ({ ...a }));
    },
    async automacao(empresaId, id) {
      const a = t.automacoes.find((x) => x.id === id && x.empresa_id === empresaId);
      return a ? { ...a } : null;
    },
    async definicaoDaVersao(automacaoId, versao) {
      return t.versoes.find((v) => v.automacao_id === automacaoId && v.versao === versao)?.definicao ?? null;
    },
    async lead(empresaId, leadId) {
      const l = t.leads.find((x) => x.id === leadId && x.empresa_id === empresaId);
      return l ? { ...l } : null;
    },
    async etapas(empresaId, ids) {
      return new Map(t.etapas.filter((e) => e.empresa_id === empresaId && ids.includes(e.id)).map((e) => [e.id, e]));
    },
    async funis(empresaId, ids) {
      return new Map(t.funis.filter((f) => f.empresa_id === empresaId && ids.includes(f.id)).map((f) => [f.id, f]));
    },
    async usuarios(empresaId, ids) {
      return new Map(t.usuarios.filter((u) => u.empresa_id === empresaId && ids.includes(u.id)).map((u) => [u.id, u]));
    },
    async empresa(empresaId) {
      return t.empresas.find((e) => e.id === empresaId) ?? null;
    },

    async descartar(d) {
      t.descartes.push({ id: uuid(), criado_em: iso(), ...d });
    },
    async criarExecucao(linha: NovaExecucao) {
      if (t.execucoes.some((x) => x.automacao_id === linha.automacao_id && x.evento_id === linha.evento_id)) return "duplicada";
      if (t.execucoes.some((x) => x.automacao_id === linha.automacao_id && x.lead_id === linha.lead_id && ativa(x))) return "duplicada";
      t.execucoes.push({ id: uuid(), locked_until: null, tentativa_passo: 0, motivo: null, alerta: false, iniciada_em: iso(), atualizada_em: iso(), terminada_em: null, ...linha, contexto: linha.contexto as Execucao["contexto"] });
      return "criada";
    },
    async execucaoDoEvento(automacaoId, eventoId) {
      return t.execucoes.some((x) => x.automacao_id === automacaoId && x.evento_id === eventoId);
    },
    async cancelarExecucoesAtivas(automacaoId, leadId, motivo, agoraIso) {
      for (const x of t.execucoes) if (x.automacao_id === automacaoId && x.lead_id === leadId && ativa(x)) Object.assign(x, { status: "cancelada", motivo, terminada_em: agoraIso, locked_until: null });
    },
    async contarExecucoes({ leadId, automacaoId, desde }) {
      return t.execucoes.filter((x) => (!leadId || x.lead_id === leadId) && (!automacaoId || x.automacao_id === automacaoId) && Date.parse(x.iniciada_em) >= Date.parse(desde)).length;
    },
    async gravarExecucao(id, lockedUntil, campos) {
      const x = t.execucoes.find((e) => e.id === id && e.locked_until === lockedUntil);
      if (!x) return false;
      Object.assign(x, campos);
      return true;
    },
    async passosDaExecucao(execucaoId, indice) {
      return t.passos.filter((p) => p.execucao_id === execucaoId && p.indice === indice).sort((a, b) => a.tentativa - b.tentativa).map((p) => ({ ...p }));
    },
    async inserirPasso(linha: NovoPasso) {
      if (t.passos.some((p) => p.execucao_id === linha.execucao_id && p.indice === linha.indice && p.tentativa === linha.tentativa)) return null;
      const id = seq++;
      t.passos.push({ id, iniciado_em: iso(), terminado_em: null, resultado: null, erro_codigo: null, erro: null, erro_detalhe: null, ...linha, status: linha.status as PassoLog["status"] });
      return id;
    },
    async atualizarPasso(id, campos) {
      const p = t.passos.find((x) => x.id === id);
      if (p) Object.assign(p, campos);
    },
    async atualizarPassosEsperando(execucaoId, indice, campos) {
      for (const p of t.passos) if (p.execucao_id === execucaoId && p.indice === indice && p.status === "esperando") Object.assign(p, campos);
    },
    async execucoesTerminadasDesde(desde) {
      return t.execucoes.filter((x) => x.terminada_em && Date.parse(x.terminada_em) >= Date.parse(desde) && ["concluida", "falhou", "simulada"].includes(x.status)).map((x) => ({ automacao_id: x.automacao_id, empresa_id: x.empresa_id, status: x.status }));
    },
    async descartesDesde(motivo, desde) {
      return t.descartes.filter((d) => d.motivo === motivo && Date.parse(d.criado_em) >= Date.parse(desde)).map((d) => ({ automacao_id: d.automacao_id, empresa_id: d.empresa_id }));
    },
    async descartesDaAutomacao(automacaoId, limite) {
      return t.descartes.filter((d) => d.automacao_id === automacaoId).slice(-limite).reverse();
    },

    async mudarStatusAutomacao(empresaId, id, status, motivo) {
      const a = t.automacoes.find((x) => x.id === id && x.empresa_id === empresaId && !x.excluida_em);
      if (!a) return false;
      if (status === "pausada_pelo_sistema" && a.status !== "ativa") return false;
      a.status = status;
      a.status_motivo = status === "ativa" ? null : motivo;
      return true;
    },
    async notificar(linhas) {
      for (const l of linhas) t.notificacoes.push({ id: uuid(), ...l });
      return linhas.length;
    },
    async criarAtividade(linha) {
      if (t.atividades.some((a) => a.automacao_execucao_id === linha.automacao_execucao_id && a.automacao_passo === linha.automacao_passo)) return { id: null, duplicada: true };
      const id = uuid();
      t.atividades.push({ id, ...linha });
      return { id, duplicada: false };
    },
    async atividadeDaExecucao(execucaoId, passo) {
      return t.atividades.find((a) => a.automacao_execucao_id === execucaoId && a.automacao_passo === passo)?.id ?? null;
    },
    async mexerNoLead(p) {
      t.mexidas.push({ ...p });
      const l = t.leads.find((x) => x.id === p.leadId && x.empresa_id === p.empresaId);
      if (!l) return { aplicado: false, motivo: "lead_sumiu" };
      if ("etapa_id" in p.esperado && (p.esperado.etapa_id ?? null) !== (l.etapa_id ?? null)) return { aplicado: false, motivo: "mudou_no_meio" };
      if ("responsavel_id" in p.esperado && (p.esperado.responsavel_id ?? null) !== (l.responsavel_id ?? null)) return { aplicado: false, motivo: "mudou_no_meio" };
      if ("etapa_id" in p.patch) {
        const e = t.etapas.find((x) => x.id === p.patch.etapa_id && x.empresa_id === p.empresaId);
        if (!e) return { aplicado: false, motivo: "destino_invalido" };
        l.etapa_id = e.id;
        l.funil_id = e.funil_id;
        l.etapa_desde = iso();
      }
      if ("responsavel_id" in p.patch) {
        if (p.patch.responsavel_id && !t.usuarios.some((u) => u.id === p.patch.responsavel_id && u.empresa_id === p.empresaId && u.ativo)) return { aplicado: false, motivo: "destino_invalido" };
        l.responsavel_id = p.patch.responsavel_id ?? null;
      }
      // o gatilho de captura do banco de verdade enfileira com ator automacao e profundidade + 1
      t.eventos.push({
        id: seq++,
        empresa_id: p.empresaId,
        lead_id: p.leadId,
        tipo: "lead_alterado",
        automacao_id: null,
        dados: { mudou: ["etapa_id" in p.patch ? "coluna" : "responsavel"], etapa: "etapa_id" in p.patch ? { para_id: p.patch.etapa_id } : null },
        ator: "automacao",
        ator_usuario_id: null,
        origem_automacao_id: p.automacaoId,
        origem_execucao_id: p.execucaoId,
        profundidade: p.profundidade + 1,
        ocorrido_em: iso(),
        status: "pendente",
        tentativas: 0,
        disponivel_em: iso(),
        locked_until: null,
      });
      return { aplicado: true };
    },
  };

  return { banco, t, chamadas };
}
