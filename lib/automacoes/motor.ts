// Automações: o motor (porte de academy-system/server/lib/automacoes/motor.js sem
// canais, WhatsApp, grupo, demanda, marcar_lead e venda).
//
// Duas filas, as duas reivindicadas pelo banco com SKIP LOCKED e prazo (lease):
//  1. Eventos (automacao_pegar_eventos: a cabeça de cada lead, em ordem). Para cada
//     automação ativa cujo gatilho bate, na ordem, a primeira barreira que não passa
//     vira um "por que não rodou" (automacao_descarte): cadeia (3 em cadeia), própria
//     (a mudança foi dela mesma), condições, intervalo mínimo, limite do lead (20/h),
//     limite da automação (pausa por excesso). Passou: cria a execução, fixando a
//     versão. Evento com mais de 6 h vira "atrasado".
//  2. Execuções vencidas (automacao_pegar_execucoes: só de automação ativa — pausar
//     segura o lead onde está). Toda gravação filtra pelo locked_until que veio na
//     reivindicação (o "token"): quem perdeu a vez não escreve. Até ~30 s por execução:
//       esperar → proximo_em, status 'esperando' (a guarda é conferida quando vence)
//       ação    → log 'executando' → preparar (só lê) → aplicar → 'feito'
//     Erro temporário tenta de novo pela regra do tipo. Se o servidor caiu no meio, a
//     linha 'executando' que sobrou diz: ação idempotente refaz; envio para fora vira
//     'incerto' (não reenvia) e a execução ganha o alerta.
// Interruptor (automacao_controle, lido a cada rodada): modo 'simulacao' roda só o
// preparar e grava 'simulado' + prévia (nada sai das tabelas automacao_*).
//
// Quem chama: POST /api/tarefas/automacoes (pg_cron) e os ganchos after() do CRM e da
// Agenda via rodarSePossivel(). Uma rodada por processo de cada vez.

import { acaoDoPasso } from "./acoes";
import type { ContextoDaAcao, Log } from "./acoes/comum";
import { cortar } from "./acoes/comum";
import type { Banco } from "./banco";
import { avaliarCondicoes } from "./condicoes";
import { etapaNoGatilho, gatilhoBate, guardaDaEspera, tiposDoEvento } from "./correspondencia";
import { emMinutos, mensagemDaFalha, normalizarDefinicao, ROTULO_DO_PASSO, temCondicoes } from "./definicao";
import { comoErroDeAcao, FALHAS_DE_CONFIGURACAO } from "./erros";
import { emLotes, esperaDaTentativa, esperaDoEvento, eventoAtrasado, REGRAS } from "./fila";
import { dataSp, montarVariaveis } from "./renderizar";
import { criarSimulador } from "./simulacao";
import type { AutomacaoLinha, Controle, Definicao, Etapa, EventoDaFila, Execucao, Lead, MotivoDoDescarte, Passo, ResumoDoEvento, TipoDeGatilho } from "./tipos";
import { fetchComIpConferido } from "./webhook/url-segura";

export { REGRAS } from "./fila";

const STATUS_QUE_CONTAM = ["feito", "falhou", "incerto", "executando"];
const PASSOS_QUE_MEXEM_NO_LEAD = ["mover_lead", "trocar_responsavel"];

export interface DepsDoMotor {
  banco: Banco;
  agora?: () => Date;
  /** ms para o orçamento (nos testes, um relógio falso). */
  relogio?: () => number;
  log?: Log;
  /** Padrão: fetchComIpConferido (o IP de cada conexão passa pela guarda de SSRF). Os testes injetam um falso. */
  fetch?: typeof fetch;
  siteUrl?: string;
  segredoDoWebhook?: string | null;
}

export interface ResultadoDaRodada {
  motivo: string;
  pulou: boolean;
  eventos: number;
  execucoes: number;
  parados: number;
  pausadas: number;
  ms: number;
}

/** As etapas que o gatilho cita (para o nome atual de cada uma). */
function etapasDoGatilho(def: Definicao): string[] {
  const g = def.gatilho;
  if (g?.tipo === "lead_mudou_coluna") return [g.de, g.para].flatMap((a) => (a.tipo === "etapas" ? a.ids : []));
  if (g?.tipo === "parado_na_coluna") return g.etapas;
  return [];
}

/** O que a execução guarda do evento (para variáveis, guarda e histórico). */
export function resumoDoEvento(evento: EventoDaFila): ResumoDoEvento {
  return {
    id: evento.id ?? null,
    tipo: evento.tipo,
    ator: evento.ator ?? null,
    ator_usuario_id: evento.ator_usuario_id ?? null,
    ocorrido_em: evento.ocorrido_em ?? null,
    profundidade: evento.profundidade ?? 0,
    origem_automacao_id: evento.origem_automacao_id ?? null,
    dados: evento.dados ?? {},
  };
}

type Resultado = { tipo: "avancar"; alerta?: boolean; simulado?: boolean; pausou?: boolean } | { tipo: "retentar"; quando: Date; feitas: number } | { tipo: "parar"; motivo: string; pausou?: boolean } | { tipo: "perdeu" };

export function criarMotor(deps: DepsDoMotor) {
  const { banco } = deps;
  const agora = deps.agora ?? (() => new Date());
  const relogio = deps.relogio ?? (() => Date.now());
  const log: Log = deps.log ?? console;
  const fetchFn: typeof fetch = deps.fetch ?? fetchComIpConferido;
  const siteUrl = (deps.siteUrl ?? "").replace(/\/$/, "");
  const segredoDoWebhook = deps.segredoDoWebhook ?? null;
  const iso = (d: Date | string | number = agora()) => new Date(d).toISOString();

  const sinosDeFalha = new Map<string, string>();
  const definicoes = new Map<string, Definicao>();

  // ── controle ──────────────────────────────────────────────────────────────

  const lerControle = () => banco.lerControle();

  /** Em simulação o motor não escreve fora das tabelas dele: nada de sino. */
  const avisaNoSino = (controle: Controle | null) => controle?.modo === "real";

  async function donoOuAdmins(empresaId: string, donoId: string | null): Promise<string[]> {
    if (donoId) {
      const m = await banco.usuarios(empresaId, [donoId]);
      if (m.get(donoId)?.ativo) return [donoId];
    }
    const e = await banco.empresa(empresaId);
    return e?.dono_id ? [e.dono_id] : [];
  }

  /** Pausa a automação pelo sistema, com o motivo, e avisa no sino uma vez (só se ela ainda estava ativa). */
  async function pausarPeloSistema(empresaId: string, automacaoId: string, motivo: string, { avisar = true }: { avisar?: boolean } = {}): Promise<boolean> {
    const atual = await banco.automacao(empresaId, automacaoId);
    if (!atual || atual.status !== "ativa") return false;
    const texto = String(motivo).slice(0, 300);
    if (!(await banco.mudarStatusAutomacao(empresaId, automacaoId, "pausada_pelo_sistema", texto))) return false;
    log.warn?.(`[automacoes] automação ${automacaoId.slice(0, 8)} pausada pelo sistema: ${texto}`);
    if (!avisar) return true;
    const para = await donoOuAdmins(empresaId, atual.criado_por);
    if (para.length > 0) {
      await banco
        .notificar(para.map((usuario_id) => ({ empresa_id: empresaId, usuario_id, tipo: "automacao_pausada", titulo: `Automação pausada: ${atual.nome}`, corpo: texto, link: `/automacoes/${automacaoId}` })))
        .catch((e) => log.error?.("[automacoes] aviso de pausa:", e instanceof Error ? e.message : e));
    }
    return true;
  }

  /** "Automação com falha" no sino do dono: no máximo um por automação por dia. */
  async function avisarFalha(automacao: { id: string; nome: string; donoId: string | null }, empresaId: string, execucaoId: string, motivo: string) {
    const dia = dataSp(iso());
    if (sinosDeFalha.get(automacao.id) === dia) return;
    sinosDeFalha.set(automacao.id, dia);
    if (sinosDeFalha.size > 5000) sinosDeFalha.delete(sinosDeFalha.keys().next().value as string);
    const para = await donoOuAdmins(empresaId, automacao.donoId);
    if (para.length === 0) return;
    await banco
      .notificar(para.map((usuario_id) => ({ empresa_id: empresaId, usuario_id, tipo: "automacao_falhou", titulo: `Automação com falha: ${automacao.nome}`, corpo: motivo, link: `/automacoes/${automacao.id}/historico?execucao=${execucaoId}` })))
      .catch((e) => log.error?.("[automacoes] aviso de falha:", e instanceof Error ? e.message : e));
  }

  // ── eventos ───────────────────────────────────────────────────────────────

  async function descartar(evento: EventoDaFila, automacaoId: string, motivo: MotivoDoDescarte, detalhe: Record<string, unknown> | null = null) {
    await banco
      .descartar({ empresa_id: evento.empresa_id, automacao_id: automacaoId, lead_id: evento.lead_id, evento_id: evento.id ?? null, motivo, detalhe })
      .catch((e) => log.error?.("[automacoes] descarte:", e instanceof Error ? e.message : e));
  }

  /** Cria a execução. Duplicada: o mesmo evento já criou (reprocesso) ou o lead já está no meio dela. */
  async function criarExecucao(evento: EventoDaFila, regra: AutomacaoLinha, def: Definicao, lead: Lead, contexto: Record<string, unknown>): Promise<"criada" | "ja_existia" | "descartada"> {
    const linha = {
      empresa_id: evento.empresa_id,
      automacao_id: regra.id,
      versao: regra.versao,
      lead_id: lead.id,
      evento_id: evento.id,
      profundidade: evento.profundidade ?? 0,
      status: "em_andamento" as const,
      passo_atual: 0 as const,
      // A hora em que devia rodar: um passo para fora com mais de 2 h de atraso é pulado.
      proximo_em: evento.ocorrido_em ?? iso(),
      contexto,
    };
    if ((await banco.criarExecucao(linha)) === "criada") return "criada";
    if (await banco.execucaoDoEvento(regra.id, evento.id)) return "ja_existia";
    if (def.opcoes.se_ja_estiver !== "recomecar") {
      await descartar(evento, regra.id, "ja_em_andamento");
      return "descartada";
    }
    // Recomeçar: a que está no meio é cancelada (e perde a vez) e a nova começa do primeiro passo.
    await banco.cancelarExecucoesAtivas(regra.id, lead.id, "Recomeçou com um novo disparo", iso());
    if ((await banco.criarExecucao(linha)) === "criada") return "criada";
    await descartar(evento, regra.id, "ja_em_andamento");
    return "descartada";
  }

  /** As barreiras, na ordem; a primeira que barra registra o porquê. */
  async function avaliarRegra(evento: EventoDaFila, regra: AutomacaoLinha, def: Definicao, lead: Lead, etapas: Map<string, Etapa>, controle: Controle | null) {
    const t = agora().getTime();
    if ((evento.profundidade ?? 0) >= REGRAS.profundidadeMaxima) return descartar(evento, regra.id, "cadeia", { profundidade: evento.profundidade });
    if (evento.origem_automacao_id && evento.origem_automacao_id === regra.id) return descartar(evento, regra.id, "propria");

    if (temCondicoes(def)) {
      const r = avaliarCondicoes(def.condicoes, lead);
      if (!r.ok) return descartar(evento, regra.id, "condicoes", { falharam: r.falharam });
    }

    const intervalo = def.opcoes.intervalo_minimo_min;
    if (intervalo > 0) {
      const recentes = await banco.contarExecucoes({ automacaoId: regra.id, leadId: lead.id, desde: iso(t - intervalo * 60_000) });
      if (recentes > 0) return descartar(evento, regra.id, "intervalo_minimo", { intervalo_min: intervalo });
    }

    const umaHora = iso(t - 3600_000);
    const doLead = await banco.contarExecucoes({ leadId: lead.id, desde: umaHora });
    if (doLead >= REGRAS.limitePorLeadPorHora) return descartar(evento, regra.id, "limite_lead", { execucoes: doLead });

    const limite = def.opcoes.limite_por_hora;
    const daRegra = await banco.contarExecucoes({ automacaoId: regra.id, desde: umaHora });
    if (daRegra >= limite) {
      await descartar(evento, regra.id, "limite_regra", { execucoes: daRegra, limite });
      await pausarPeloSistema(evento.empresa_id, regra.id, `Excesso: passou de ${limite} execuções na última hora.`, { avisar: avisaNoSino(controle) });
      return null;
    }

    const contexto = { evento: resumoDoEvento(evento), etapa_no_gatilho: etapaNoGatilho(evento, lead, etapas) };
    return criarExecucao(evento, regra, def, lead, contexto);
  }

  /** Um evento reivindicado: devolve o status final ('processado' ou 'ignorado'); lança no erro. */
  async function tratarEvento(evento: EventoDaFila, controle: Controle | null): Promise<"processado" | "ignorado"> {
    const empresaId = evento.empresa_id;
    const tipos = tiposDoEvento(evento);
    if (tipos.length === 0) return "processado";
    if (evento.tipo === "parado_na_coluna" && !evento.automacao_id) return "processado";
    const regras = await banco.automacoesAtivas(empresaId, evento.tipo === "parado_na_coluna" ? { id: evento.automacao_id! } : { tipos });
    if (regras.length === 0) return "processado";

    const comDef = regras.map((regra) => ({ regra, def: normalizarDefinicao(regra.definicao) }));
    const d = evento.dados ?? {};
    const etapaDoEvento = (d.etapa && typeof d.etapa === "object" ? d.etapa : {}) as Record<string, unknown>;
    const etapas = await banco.etapas(empresaId, [...comDef.flatMap((x) => etapasDoGatilho(x.def)), etapaDoEvento.de_id as string | undefined, etapaDoEvento.para_id as string | undefined]);
    const batem = comDef.filter(({ regra, def }) => gatilhoBate(def, evento, { automacaoId: regra.id, etapas }).bate);
    if (batem.length === 0) return "processado";

    if (eventoAtrasado(evento.ocorrido_em, agora())) {
      for (const { regra } of batem) await descartar(evento, regra.id, "atrasado");
      return "ignorado";
    }
    const lead = await banco.lead(empresaId, evento.lead_id);
    if (!lead) return "processado";
    for (const { regra, def } of batem) await avaliarRegra(evento, regra, def, lead, etapas, controle);
    return "processado";
  }

  /** Processa um evento reivindicado e fecha a linha dele (o token é o locked_until). */
  async function processarEvento(evento: EventoDaFila, controle: Controle | null): Promise<string> {
    try {
      const status = await tratarEvento(evento, controle);
      await banco.fecharEvento(evento.id, evento.locked_until, { status, processado_em: iso(), locked_until: null, ...(status === "ignorado" ? { erro: "atrasado" } : {}) });
      return status;
    } catch (e) {
      const tentativas = Number(evento.tentativas) || 1;
      const erro = String(e instanceof Error ? e.message : e).slice(0, 500);
      log.error?.(`[automacoes] evento ${evento.id} (tentativa ${tentativas}):`, erro);
      const espera = esperaDoEvento(tentativas);
      const campos =
        espera === null
          ? { status: "erro", erro, processado_em: iso(), locked_until: null }
          : { status: "pendente", erro, locked_until: null, disponivel_em: iso(agora().getTime() + espera) };
      await banco.fecharEvento(evento.id, evento.locked_until, campos).catch((e2) => log.error?.("[automacoes] devolver evento:", e2 instanceof Error ? e2.message : e2));
      return campos.status;
    }
  }

  // ── execuções ─────────────────────────────────────────────────────────────

  /** A definição de uma versão (imutável: guardada para sempre neste processo). */
  async function definicaoDaVersao(automacaoId: string, versao: number): Promise<Definicao | null> {
    const chave = `${automacaoId}:${versao}`;
    const guardada = definicoes.get(chave);
    if (guardada) return guardada;
    const bruta = await banco.definicaoDaVersao(automacaoId, versao);
    if (!bruta) return null;
    const def = normalizarDefinicao(bruta);
    definicoes.set(chave, def);
    if (definicoes.size > 2000) definicoes.delete(definicoes.keys().next().value as string);
    return def;
  }

  async function inserirLog(exec: Execucao, indice: number, tipo: string, tentativa: number, campos: Record<string, unknown>) {
    return banco.inserirPasso({ execucao_id: exec.id, empresa_id: exec.empresa_id, automacao_id: exec.automacao_id, indice, tipo, tentativa, status: String(campos.status ?? "executando"), ...campos });
  }

  async function fecharLog(id: number, campos: Record<string, unknown>) {
    const limpos: Record<string, unknown> = { ...campos, terminado_em: iso() };
    if (limpos.erro) limpos.erro = String(limpos.erro).slice(0, 500);
    if (limpos.erro_detalhe) limpos.erro_detalhe = String(limpos.erro_detalhe).slice(0, 2000);
    const resultado = limpos.resultado as Record<string, unknown> | null | undefined;
    if (resultado?.previa) limpos.resultado = { ...resultado, previa: cortar(resultado.previa, 500) };
    await banco.atualizarPasso(id, limpos);
  }

  async function carregarVars(empresaId: string, lead: Lead, evento: ResumoDoEvento | undefined, automacao: { nome: string }) {
    const d = (evento?.dados ?? {}) as Record<string, unknown>;
    const resp = (d.responsavel && typeof d.responsavel === "object" ? d.responsavel : {}) as Record<string, unknown>;
    const [etapas, funis, pessoas, empresa] = await Promise.all([
      banco.etapas(empresaId, [lead.etapa_id]),
      banco.funis(empresaId, [lead.funil_id]),
      banco.usuarios(empresaId, [lead.responsavel_id, typeof resp.de === "string" ? resp.de : null]),
      banco.empresa(empresaId),
    ]);
    return montarVariaveis({
      lead,
      etapa: lead.etapa_id ? (etapas.get(lead.etapa_id) ?? null) : null,
      funil: lead.funil_id ? (funis.get(lead.funil_id) ?? null) : null,
      responsavel: lead.responsavel_id ? (pessoas.get(lead.responsavel_id) ?? null) : null,
      responsavelAnterior: typeof resp.de === "string" ? (pessoas.get(resp.de) ?? null) : null,
      evento: evento ?? null,
      automacao,
      empresa,
      siteUrl,
      agora: agora(),
    });
  }

  function montarCtx(x: {
    empresaId: string;
    automacao: ContextoDaAcao["automacao"];
    execucao: ContextoDaAcao["execucao"];
    passo: Passo;
    indice: number;
    tentativa?: number;
    lead: Lead;
    vars: Record<string, string>;
    evento?: ResumoDoEvento | null;
    simulacao?: boolean;
  }): ContextoDaAcao {
    return {
      banco,
      agora,
      log,
      fetch: fetchFn,
      siteUrl,
      segredoDoWebhook,
      empresaId: x.empresaId,
      automacao: x.automacao,
      execucao: x.execucao,
      passo: x.passo,
      indice: x.indice,
      tentativa: x.tentativa ?? 1,
      lead: x.lead,
      vars: x.vars,
      evento: x.evento ?? null,
      simulacao: !!x.simulacao,
    };
  }

  /** Um passo de ação. Devolve o que a execução faz depois. */
  async function executarPasso(x: { exec: Execucao; automacao: ContextoDaAcao["automacao"]; passo: Passo; indice: number; lead: Lead; vars: Record<string, string>; evento?: ResumoDoEvento; controle: Controle | null; previsto: Date }): Promise<Resultado> {
    const { exec, automacao, passo, indice, controle } = x;
    const acao = acaoDoPasso(passo.tipo);
    const seFalhar = "se_falhar" in passo ? passo.se_falhar : "parar";
    const continuarOuParar = (motivo: string): { tipo: "avancar" } | { tipo: "parar"; motivo: string } => (seFalhar === "continuar" ? { tipo: "avancar" } : { tipo: "parar", motivo });
    const linhas = await banco.passosDaExecucao(exec.id, indice);
    const seq = linhas.reduce((m, l) => Math.max(m, Number(l.tentativa) || 0), 0) + 1;
    const feitas = linhas.filter((l) => STATUS_QUE_CONTAM.includes(l.status)).length;

    if (!acao) {
      const id = await inserirLog(exec, indice, passo.tipo, seq, { status: "executando" });
      if (!id) return { tipo: "perdeu" };
      await fecharLog(id, { status: "falhou", erro_codigo: "ERRO_INTERNO", erro: mensagemDaFalha("ERRO_INTERNO"), erro_detalhe: `tipo de passo desconhecido: ${passo.tipo}` });
      return continuarOuParar(mensagemDaFalha("ERRO_INTERNO"));
    }

    // O servidor caiu no meio da tentativa anterior (a linha ficou 'executando').
    const orfa = linhas.find((l) => l.status === "executando");
    if (orfa) {
      if (acao.externa) {
        await fecharLog(orfa.id, { status: "incerto", erro: "O servidor parou no meio do envio. Não foi reenviado para não duplicar: confira se saiu." });
        return { tipo: "avancar", alerta: true };
      }
      await fecharLog(orfa.id, { status: "falhou", erro_codigo: "ERRO_INTERNO", erro: mensagemDaFalha("ERRO_INTERNO"), erro_detalhe: "O servidor parou no meio do passo; a próxima tentativa refaz (sem duplicar)." });
      if (feitas >= acao.maxTentativas(passo)) return continuarOuParar(mensagemDaFalha("ERRO_INTERNO"));
    }

    // Passo para fora atrasado demais (fila parada, automação reativada).
    if (acao.externa && agora().getTime() - x.previsto.getTime() > REGRAS.externoAtrasadoMs) {
      const id = await inserirLog(exec, indice, passo.tipo, seq, { status: "pulado", erro_codigo: "ATRASADO", erro: mensagemDaFalha("ATRASADO"), terminado_em: iso() });
      return id ? { tipo: "avancar" } : { tipo: "perdeu" };
    }

    const simulacao = controle?.modo !== "real";
    const logId = await inserirLog(exec, indice, passo.tipo, seq, { status: "executando" });
    if (!logId) return { tipo: "perdeu" };
    const ctx = montarCtx({ empresaId: exec.empresa_id, automacao, execucao: { id: exec.id, profundidade: exec.profundidade ?? 0 }, passo, indice, tentativa: feitas + 1, lead: x.lead, vars: x.vars, evento: x.evento ?? null, simulacao });

    const pausarSeConfig = async (codigo: string | null, mensagem: string | null) => {
      if (!codigo || !FALHAS_DE_CONFIGURACAO.has(codigo)) return false;
      return pausarPeloSistema(exec.empresa_id, automacao.id, `${ROTULO_DO_PASSO[passo.tipo]} (passo ${indice + 1}): ${mensagem ?? mensagemDaFalha(codigo)}`, { avisar: avisaNoSino(controle) });
    };

    const falhou = async (e: unknown): Promise<Resultado> => {
      const erro = comoErroDeAcao(e);
      if (erro.pular) {
        await fecharLog(logId, { status: "pulado", erro_codigo: erro.codigo, erro: erro.message });
        return { tipo: "avancar" };
      }
      const espera = erro.transitorio ? esperaDaTentativa(acao, passo, feitas + 1) : null;
      await fecharLog(logId, { status: "falhou", erro_codigo: erro.codigo, erro: erro.message, erro_detalhe: erro.detalhe });
      const pausou = await pausarSeConfig(erro.codigo, erro.message);
      if (espera !== null && !pausou) return { tipo: "retentar", quando: new Date(agora().getTime() + espera), feitas: feitas + 1 };
      return { ...continuarOuParar(erro.message), pausou };
    };

    let prep;
    try {
      prep = await acao.preparar(ctx);
    } catch (e) {
      return falhou(e);
    }
    if (prep.pular) {
      const mensagem = prep.motivo ?? (prep.codigo ? mensagemDaFalha(prep.codigo) : null);
      await fecharLog(logId, { status: "pulado", erro_codigo: prep.codigo, erro: mensagem });
      const pausou = await pausarSeConfig(prep.codigo, mensagem);
      return { tipo: "avancar", pausou };
    }
    if (simulacao) {
      await fecharLog(logId, { status: "simulado", resultado: { previa: prep.previa ?? prep.texto, texto: prep.texto, alertas: prep.alertas } });
      return { tipo: "avancar", simulado: true };
    }
    try {
      const { resultado } = await acao.aplicar(prep.plano, ctx);
      await fecharLog(logId, { status: "feito", resultado: resultado ?? null });
      return { tipo: "avancar" };
    } catch (e) {
      return falhou(e);
    }
  }

  /** Uma execução reivindicada (locked_until = o token de escrita). */
  async function processarExecucao(exec: Execucao, controle: Controle | null): Promise<void> {
    const inicio = relogio();
    const gravar = (campos: Record<string, unknown>) => banco.gravarExecucao(exec.id, exec.locked_until, { ...campos, atualizada_em: iso() });
    const terminar = (status: string, motivo: string | null = null) => gravar({ status, motivo: motivo ? String(motivo).slice(0, 300) : null, terminada_em: iso(), locked_until: null });
    const soltar = (extra: Record<string, unknown> = {}) => gravar({ ...extra, locked_until: null });

    try {
      const empresaId = exec.empresa_id;
      const regra = await banco.automacao(empresaId, exec.automacao_id);
      if (!regra || regra.excluida_em) return void (await terminar("cancelada", "Automação apagada"));
      // Pausada no meio: segura o lead onde está até reativar.
      if (regra.status !== "ativa") return void (await soltar());
      const def = await definicaoDaVersao(exec.automacao_id, exec.versao);
      if (!def) return void (await terminar("falhou", "A versão desta automação não foi encontrada."));
      const automacao = { id: regra.id, nome: regra.nome, donoId: regra.criado_por, gatilhoTipo: (def.gatilho?.tipo ?? regra.gatilho_tipo) as TipoDeGatilho | null };

      let lead = await banco.lead(empresaId, exec.lead_id);
      if (!lead) return void (await terminar("cancelada", "O lead foi apagado"));

      const contexto = { ...(exec.contexto && typeof exec.contexto === "object" ? exec.contexto : {}) };
      const passos = def.passos;
      let atual = Number(exec.passo_atual) || 0;
      const previsto = new Date(exec.proximo_em ?? iso());
      let vars: Record<string, string> | null = null;
      const lerVars = async () => {
        vars ??= await carregarVars(empresaId, lead!, contexto.evento, { nome: regra.nome });
        return vars;
      };

      // A espera venceu: a guarda decide se segue.
      if (exec.status === "esperando" && passos[atual]?.tipo === "esperar") {
        const passo = passos[atual] as Extract<Passo, { tipo: "esperar" }>;
        const g = passo.guarda === "ainda_na_coluna" ? guardaDaEspera(contexto.etapa_no_gatilho, lead) : { ok: true, motivo: null };
        if (!g.ok) {
          await banco.atualizarPassosEsperando(exec.id, atual, { status: "pulado", erro: g.motivo, terminado_em: iso() });
          return void (await terminar("cancelada", g.motivo));
        }
        await banco.atualizarPassosEsperando(exec.id, atual, { status: "feito", terminado_em: iso() });
        atual += 1;
        if (!(await gravar({ passo_atual: atual, tentativa_passo: 0, status: "em_andamento" }))) return;
      }

      while (atual < passos.length) {
        if (relogio() - inicio > REGRAS.orcamentoDaExecucaoMs) return void (await soltar({ status: "em_andamento", passo_atual: atual, proximo_em: iso() }));
        const passo = passos[atual]!;

        if (passo.tipo === "esperar") {
          const minutos = emMinutos(passo.quantidade, passo.unidade);
          const ate = new Date(agora().getTime() + (Number.isFinite(minutos) ? minutos : 0) * 60_000);
          const ultimas = await banco.passosDaExecucao(exec.id, atual);
          const seq = ultimas.reduce((m, l) => Math.max(m, Number(l.tentativa) || 0), 0) + 1;
          if (!(await inserirLog(exec, atual, "esperar", seq, { status: "esperando", resultado: { ate: iso(ate) } }))) return;
          return void (await soltar({ status: "esperando", passo_atual: atual, tentativa_passo: 0, proximo_em: iso(ate) }));
        }

        const r = await executarPasso({ exec, automacao, passo, indice: atual, lead, vars: await lerVars(), evento: contexto.evento, controle, previsto });
        if (r.tipo === "perdeu") return;
        if (r.tipo === "retentar") return void (await soltar({ status: "em_andamento", passo_atual: atual, tentativa_passo: r.feitas, proximo_em: iso(r.quando) }));
        if (r.tipo === "parar") {
          if (!(await terminar("falhou", r.motivo))) return;
          if (avisaNoSino(controle)) await avisarFalha(automacao, empresaId, exec.id, r.motivo);
          return;
        }
        // Avançou. Depois de mexer no lead, os próximos passos leem o lead de agora.
        if (PASSOS_QUE_MEXEM_NO_LEAD.includes(passo.tipo) && controle?.modo === "real") {
          lead = (await banco.lead(empresaId, exec.lead_id)) ?? lead;
          vars = null;
        }
        atual += 1;
        const campos: Record<string, unknown> = { passo_atual: atual, tentativa_passo: 0 };
        if (r.alerta) campos.alerta = true;
        if (r.simulado && !contexto.simulada) {
          contexto.simulada = true;
          campos.contexto = contexto;
        }
        // A automação foi pausada (configuração quebrada): segura o lead no próximo passo.
        if (r.pausou) return void (await soltar({ ...campos, status: "em_andamento" }));
        if (!(await gravar(campos))) return;
      }
      await terminar(contexto.simulada ? "simulada" : "concluida");
    } catch (e) {
      log.error?.(`[automacoes] execução ${exec.id.slice(0, 8)}:`, e instanceof Error ? e.message : e);
      // Solta a vez; a próxima rodada tenta de novo (o lease também venceria).
      await soltar({ proximo_em: iso(agora().getTime() + 30_000) }).catch(() => undefined);
    }
  }

  // ── rodadas ───────────────────────────────────────────────────────────────

  /** Sinal de vida e eventos velhos demais (mais de 6 h na fila) viram "atrasado". */
  async function sinalDeVida() {
    await banco.marcarMotorVisto(iso());
    await banco.ignorarEventosVelhos(iso(agora().getTime() - REGRAS.eventoVelhoMs), iso());
  }

  /** O disjuntor: falhas repetidas e laços pausam a automação. */
  async function disjuntor(controle: Controle | null = null): Promise<number> {
    const avisar = avisaNoSino(controle);
    const desde = iso(agora().getTime() - 3600_000);
    const porRegra = new Map<string, { empresaId: string; falhas: number; total: number }>();
    for (const e of await banco.execucoesTerminadasDesde(desde)) {
      const x = porRegra.get(e.automacao_id) ?? { empresaId: e.empresa_id, falhas: 0, total: 0 };
      x.total += 1;
      if (e.status === "falhou") x.falhas += 1;
      porRegra.set(e.automacao_id, x);
    }
    let pausadas = 0;
    for (const [id, x] of porRegra) {
      if (x.falhas >= REGRAS.falhasParaPausar && x.falhas / x.total >= REGRAS.taxaDeFalhaParaPausar) {
        if (await pausarPeloSistema(x.empresaId, id, `Falhas repetidas: ${x.falhas} de ${x.total} execuções falharam na última hora.`, { avisar })) pausadas += 1;
      }
    }
    const porCadeia = new Map<string, { empresaId: string; n: number }>();
    for (const c of await banco.descartesDesde("cadeia", desde)) {
      const x = porCadeia.get(c.automacao_id) ?? { empresaId: c.empresa_id, n: 0 };
      x.n += 1;
      porCadeia.set(c.automacao_id, x);
    }
    for (const [id, x] of porCadeia) {
      if (x.n > REGRAS.cadeiasParaPausar && (await pausarPeloSistema(x.empresaId, id, `Laço: disparou em cadeia com outras automações ${x.n} vezes na última hora.`, { avisar }))) pausadas += 1;
    }
    return pausadas;
  }

  /** "Parado na coluna" (a varredura é do banco) e o disjuntor. */
  async function varrer(limite = REGRAS.paradosPorRodada, controle: Controle | null = null) {
    let novos = 0;
    try {
      novos = await banco.varrerParados(limite);
    } catch (e) {
      log.error?.("[automacoes] varredura dos parados:", e instanceof Error ? e.message : e);
    }
    const pausadas = await disjuntor(controle);
    return { novos, pausadas };
  }

  let rodando: Promise<ResultadoDaRodada> | null = null;
  let pedidoNaFila = false;

  /** Uma rodada inteira. Trava por processo: durante uma rodada, o pedido fica para logo depois dela. */
  async function rodar({ orcamentoMs = REGRAS.orcamentoDaRodadaMs, motivo = "manual" }: { orcamentoMs?: number; motivo?: string } = {}): Promise<ResultadoDaRodada> {
    const emCurso = (): Promise<ResultadoDaRodada> | null => rodando;
    const anteriorEmCurso = emCurso();
    if (anteriorEmCurso) {
      pedidoNaFila = true;
      const anterior = await anteriorEmCurso;
      if (!pedidoNaFila) return { ...anterior, pulou: true };
      pedidoNaFila = false;
      // Outro pedido que esperava junto já começou a rodada seguinte.
      if (emCurso()) return { ...anterior, pulou: true };
    }
    const inicio = relogio();
    const resultado: ResultadoDaRodada = { motivo, pulou: false, eventos: 0, execucoes: 0, parados: 0, pausadas: 0, ms: 0 };
    rodando = (async () => {
      try {
        const controle = await lerControle();
        if (!controle) return resultado;
        await sinalDeVida();
        const v = await varrer(REGRAS.paradosPorRodada, controle);
        resultado.parados = v.novos;
        resultado.pausadas = v.pausadas;
        const sobra = () => orcamentoMs - (relogio() - inicio);
        for (const lote of emLotes(await banco.pegarEventos(REGRAS.eventosPorRodada), REGRAS.emParalelo)) {
          if (sobra() <= 0) break;
          await Promise.all(lote.map((e) => processarEvento(e, controle)));
          resultado.eventos += lote.length;
        }
        for (const lote of emLotes(await banco.pegarExecucoes(REGRAS.execucoesPorRodada), REGRAS.emParalelo)) {
          if (sobra() <= 0) break;
          await Promise.all(lote.map((x) => processarExecucao(x, controle)));
          resultado.execucoes += lote.length;
        }
        return resultado;
      } catch (e) {
        log.error?.(`[automacoes] rodada (${motivo}):`, e instanceof Error ? e.message : e);
        return resultado;
      } finally {
        resultado.ms = relogio() - inicio;
        rodando = null;
      }
    })();
    return rodando;
  }

  const simulador = criarSimulador({ banco, agora, carregarVars, montarCtx });

  return {
    lerControle,
    rodar,
    processarEvento,
    processarExecucao,
    sinalDeVida,
    disjuntor,
    varrer,
    pausarPeloSistema,
    simular: simulador.simular,
  };
}

export type Motor = ReturnType<typeof criarMotor>;

// ─── o motor do processo e o gancho dos after() ───────────────────────────────

let motorCompartilhado: Motor | null = null;

/** O motor deste processo, com o cliente admin (service role). Um só por processo. */
export async function motorPadrao(): Promise<Motor> {
  if (motorCompartilhado) return motorCompartilhado;
  const [{ criarClienteAdmin }, { criarBancoSupabase }] = await Promise.all([import("@/lib/supabase/admin"), import("./banco")]);
  motorCompartilhado = criarMotor({
    banco: criarBancoSupabase(criarClienteAdmin()),
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "",
    segredoDoWebhook: process.env.AUTOMACOES_WEBHOOK_SEGREDO?.trim() || null,
  });
  return motorCompartilhado;
}

/**
 * Gancho para os after() do CRM (moverLead, criarLead) e da Agenda (mudarStatus):
 * roda uma rodada curta se o módulo estiver ligado no config. Nunca lança.
 * Aceita `rodarSePossivel()`, `rodarSePossivel("crm")` ou `rodarSePossivel({ motivo })`.
 */
export async function rodarSePossivel(opcoes: string | { motivo?: string } = "after"): Promise<void> {
  const motivo = typeof opcoes === "string" ? opcoes : (opcoes?.motivo ?? "after");
  try {
    const { moduloLigado } = await import("@/lib/recria/config");
    if (!moduloLigado("automacoes")) return;
    const motor = await motorPadrao();
    await motor.rodar({ motivo, orcamentoMs: 20_000 });
  } catch (e) {
    console.error("[automacoes] rodarSePossivel:", e instanceof Error ? e.message : e);
  }
}
