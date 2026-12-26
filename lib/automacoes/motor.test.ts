import { describe, expect, it, vi } from "vitest";
import { criarMotor } from "./motor";
import { esperaDoEvento, REGRAS } from "./fila";
import { criarBancoFalso, type Tabelas } from "./testes/banco-falso";
import type { AutomacaoLinha, Controle, Definicao, EventoDaFila, Execucao, Lead, Passo } from "./tipos";

// O motor com o banco falso (testes/banco-falso.ts): barreiras na ordem do §3.7,
// esperas da fila, execução com espera, "executando" órfã e modo simulação.

const T0 = Date.parse("2026-12-05T12:00:00.000Z");
const EMPRESA = "c0000000-0000-4000-8000-000000000001";
const FUNIL = "f0000000-0000-4000-8000-000000000001";
const NOVO = "e0000000-0000-4000-8000-000000000001";
const PROPOSTA = "e0000000-0000-4000-8000-000000000002";
const ANA = "a0000000-0000-4000-8000-0000000000a1";
const BRUNO = "a0000000-0000-4000-8000-0000000000b1";
const LEAD = "d0000000-0000-4000-8000-000000000001";
const AUTO = "b0000000-0000-4000-8000-000000000001";
const OUTRA_AUTO = "b0000000-0000-4000-8000-000000000002";

const passoTarefa: Passo = { id: "p1", tipo: "criar_tarefa", titulo: "Ligar para {{lead.nome}}", descricao: "", para: { tipo: "responsavel_do_lead" }, prazo: { quantidade: 1, unidade: "dias" }, se_falhar: "parar" };

function definicao(extra: Partial<Definicao> = {}, opcoes: Partial<Definicao["opcoes"]> = {}): Definicao {
  return {
    v: 1,
    gatilho: { tipo: "lead_mudou_coluna", funil_id: null, de: { tipo: "qualquer" }, para: { tipo: "etapas", ids: [PROPOSTA] } },
    condicoes: { op: "and", items: [] },
    passos: [passoTarefa],
    ...extra,
    opcoes: { intervalo_minimo_min: 0, limite_por_hora: 100, se_ja_estiver: "ignorar", ...opcoes },
  };
}

const lead: Lead = {
  id: LEAD,
  empresa_id: EMPRESA,
  nome: "Maria Souza",
  telefone: "34999999999",
  email: null,
  funil_id: FUNIL,
  etapa_id: PROPOSTA,
  responsavel_id: BRUNO,
  origem: "Indicação",
  status: "ativo",
  valor_estimado_centavos: 500000,
  etiquetas: [],
  etapa_desde: new Date(T0).toISOString(),
  criado_em: new Date(T0 - 86_400_000).toISOString(),
};

function automacao(def: Definicao, extra: Partial<AutomacaoLinha> = {}): AutomacaoLinha {
  return {
    id: AUTO,
    empresa_id: EMPRESA,
    nome: "Proposta: ligar",
    descricao: null,
    status: "ativa",
    status_motivo: null,
    versao: 1,
    criado_por: ANA,
    gatilho_tipo: def.gatilho?.tipo ?? null,
    definicao: def,
    ativada_em: new Date(T0 - 86_400_000).toISOString(),
    criado_em: new Date(T0 - 86_400_000).toISOString(),
    atualizado_em: new Date(T0 - 86_400_000).toISOString(),
    excluida_em: null,
    ...extra,
  };
}

function montar({ def = definicao(), modo = "real", extra = {} }: { def?: Definicao; modo?: Controle["modo"]; extra?: Partial<Tabelas> } = {}) {
  let agora = T0;
  const relogio = () => new Date(agora);
  const { banco, t } = criarBancoFalso(
    {
      controle: { modo, captura_ligada: true, motor_visto_em: null },
      automacoes: [automacao(def)],
      versoes: [{ automacao_id: AUTO, versao: 1, definicao: def }],
      leads: [lead],
      etapas: [
        { id: NOVO, empresa_id: EMPRESA, funil_id: FUNIL, nome: "Novo", posicao: 0, tipo: "normal" },
        { id: PROPOSTA, empresa_id: EMPRESA, funil_id: FUNIL, nome: "Proposta", posicao: 1, tipo: "normal" },
      ],
      funis: [{ id: FUNIL, empresa_id: EMPRESA, nome: "Comercial" }],
      usuarios: [
        { id: ANA, empresa_id: EMPRESA, nome: "Ana Admin", email: "ana@exemplo.com", papel: "admin", ativo: true },
        { id: BRUNO, empresa_id: EMPRESA, nome: "Bruno Vendas", email: "bruno@exemplo.com", papel: "membro", ativo: true },
      ],
      empresas: [{ id: EMPRESA, nome: "Clínica Sorriso", dono_id: ANA }],
      ...extra,
    },
    { agora: relogio },
  );
  const fetchFalso = vi.fn(async () => new Response("ok", { status: 200 }));
  const motor = criarMotor({ banco, agora: relogio, relogio: () => agora, log: {}, fetch: fetchFalso as unknown as typeof fetch, siteUrl: "https://sistema.exemplo.com.br" });
  let seq = 1;
  const enfileirar = (x: Partial<EventoDaFila> = {}): EventoDaFila => {
    const e: EventoDaFila = {
      id: seq++,
      empresa_id: EMPRESA,
      lead_id: LEAD,
      tipo: "lead_alterado",
      automacao_id: null,
      dados: { mudou: ["coluna"], etapa: { de_id: NOVO, para_id: PROPOSTA, de_nome: "Novo", para_nome: "Proposta" } },
      ator: "usuario",
      ator_usuario_id: ANA,
      origem_automacao_id: null,
      origem_execucao_id: null,
      profundidade: 0,
      ocorrido_em: new Date(agora).toISOString(),
      status: "pendente",
      tentativas: 0,
      disponivel_em: new Date(agora).toISOString(),
      locked_until: null,
      ...x,
    };
    t.eventos.push(e);
    return e;
  };
  /** Uma execução que já existia (para o órfão, os limites e o intervalo). */
  const execucao = (x: Partial<Execucao> = {}): Execucao => {
    const e: Execucao = {
      id: `90000000-0000-4000-8000-${String(seq++).padStart(12, "0")}`,
      empresa_id: EMPRESA,
      automacao_id: AUTO,
      versao: 1,
      lead_id: LEAD,
      evento_id: 9000 + seq,
      profundidade: 0,
      status: "concluida",
      passo_atual: 1,
      proximo_em: new Date(agora - 1000).toISOString(),
      locked_until: null,
      tentativa_passo: 0,
      contexto: {},
      motivo: null,
      alerta: false,
      iniciada_em: new Date(agora - 10 * 60_000).toISOString(),
      atualizada_em: new Date(agora - 10 * 60_000).toISOString(),
      terminada_em: null,
      ...x,
    };
    t.execucoes.push(e);
    return e;
  };
  return {
    motor,
    banco,
    t,
    fetchFalso,
    enfileirar,
    execucao,
    avancar: (ms: number) => {
      agora += ms;
    },
  };
}

describe("motor: caminho feliz", () => {
  it("evento que bate cria a execução e, no modo real, cria a tarefa para o responsável (concluída)", async () => {
    const m = montar();
    m.enfileirar();
    const r = await m.motor.rodar({ motivo: "teste" });
    expect(r).toMatchObject({ pulou: false, eventos: 1, execucoes: 1 });
    expect(m.t.eventos[0]!.status).toBe("processado");
    expect(m.t.execucoes).toHaveLength(1);
    expect(m.t.execucoes[0]!.status).toBe("concluida");
    expect(m.t.atividades).toHaveLength(1);
    expect(m.t.atividades[0]).toMatchObject({ titulo: "Ligar para Maria Souza", responsavel_id: BRUNO, origem: "automacao", automacao_passo: 0, lead_id: LEAD });
    expect(m.t.passos.map((p) => p.status)).toEqual(["feito"]);
    expect(m.t.controle?.motor_visto_em).toBeTruthy();
  });

  it("modo simulação: o passo fica 'simulado' com a prévia, a execução 'simulada' e nada é criado", async () => {
    const m = montar({ modo: "simulacao" });
    m.enfileirar();
    await m.motor.rodar();
    expect(m.t.execucoes[0]!.status).toBe("simulada");
    expect(m.t.passos[0]!.status).toBe("simulado");
    expect(String(m.t.passos[0]!.resultado?.previa)).toContain("Ligar para Maria Souza");
    expect(m.t.atividades).toHaveLength(0);
    expect(m.t.notificacoes).toHaveLength(0);
  });

  it("o mesmo evento processado de novo não cria outra execução (23505 = já existia, sem descarte)", async () => {
    const m = montar();
    m.enfileirar();
    await m.motor.rodar();
    Object.assign(m.t.eventos[0]!, { status: "pendente", locked_until: null });
    await m.motor.rodar();
    expect(m.t.execucoes).toHaveLength(1);
    expect(m.t.descartes).toHaveLength(0);
    expect(m.t.atividades).toHaveLength(1);
  });

  it("evento que não bate (foi para outra coluna) não cria nada nem descarte", async () => {
    const m = montar();
    m.enfileirar({ dados: { mudou: ["coluna"], etapa: { de_id: PROPOSTA, para_id: NOVO, de_nome: "Proposta", para_nome: "Novo" } } });
    await m.motor.rodar();
    expect(m.t.execucoes).toHaveLength(0);
    expect(m.t.descartes).toHaveLength(0);
    expect(m.t.eventos[0]!.status).toBe("processado");
  });
});

describe("motor: barreiras (cadeia → própria → condições → intervalo → 20/lead/h → limite da regra)", () => {
  it("cadeia: profundidade 3 é descartada; 2 ainda passa", async () => {
    const m = montar();
    m.enfileirar({ profundidade: REGRAS.profundidadeMaxima, ator: "automacao", origem_automacao_id: OUTRA_AUTO });
    await m.motor.rodar();
    expect(m.t.descartes.map((d) => d.motivo)).toEqual(["cadeia"]);
    expect(m.t.execucoes).toHaveLength(0);

    const n = montar();
    n.enfileirar({ profundidade: 2, ator: "automacao", origem_automacao_id: OUTRA_AUTO });
    await n.motor.rodar();
    expect(n.t.descartes).toHaveLength(0);
    expect(n.t.execucoes).toHaveLength(1);
  });

  it("a primeira barreira que barra é a que fica registrada (cadeia antes de condições)", async () => {
    const m = montar({ def: definicao({ condicoes: { op: "and", items: [{ campo: "origem", op: "igual", valor: "Site" }] } }) });
    m.enfileirar({ profundidade: 3, origem_automacao_id: OUTRA_AUTO });
    await m.motor.rodar();
    expect(m.t.descartes.map((d) => d.motivo)).toEqual(["cadeia"]);
  });

  it("própria: a mudança foi feita por esta mesma automação", async () => {
    const m = montar();
    m.enfileirar({ profundidade: 1, ator: "automacao", origem_automacao_id: AUTO });
    await m.motor.rodar();
    expect(m.t.descartes.map((d) => d.motivo)).toEqual(["propria"]);
  });

  it("condições: o lead não cumpre (origem Indicação ≠ Site)", async () => {
    const m = montar({ def: definicao({ condicoes: { op: "and", items: [{ campo: "origem", op: "igual", valor: "Site" }] } }) });
    m.enfileirar();
    await m.motor.rodar();
    expect(m.t.descartes[0]).toMatchObject({ motivo: "condicoes", detalhe: { falharam: [0] } });
    expect(m.t.execucoes).toHaveLength(0);
  });

  it("intervalo mínimo: já rodou para este lead há 10 min com intervalo de 60 min", async () => {
    const m = montar({ def: definicao({}, { intervalo_minimo_min: 60 }) });
    m.execucao({ iniciada_em: new Date(T0 - 10 * 60_000).toISOString(), terminada_em: new Date(T0 - 9 * 60_000).toISOString() });
    m.enfileirar();
    await m.motor.rodar();
    expect(m.t.descartes.map((d) => d.motivo)).toEqual(["intervalo_minimo"]);
  });

  it("limite do lead: 20 execuções na última hora (de qualquer automação) barram a 21ª", async () => {
    const m = montar();
    for (let i = 0; i < REGRAS.limitePorLeadPorHora; i++) m.execucao({ automacao_id: OUTRA_AUTO });
    m.enfileirar();
    await m.motor.rodar();
    expect(m.t.descartes.map((d) => d.motivo)).toEqual(["limite_lead"]);
  });

  it("limite da regra: passou do limite por hora → descarte e a automação é pausada pelo sistema (com aviso no sino no modo real)", async () => {
    const m = montar({ def: definicao({}, { limite_por_hora: 3 }) });
    for (let i = 0; i < 3; i++) m.execucao({ lead_id: `d0000000-0000-4000-8000-00000000010${i}` });
    m.enfileirar();
    await m.motor.rodar();
    expect(m.t.descartes.map((d) => d.motivo)).toEqual(["limite_regra"]);
    expect(m.t.automacoes[0]!.status).toBe("pausada_pelo_sistema");
    expect(m.t.notificacoes).toHaveLength(1);
    expect(m.t.notificacoes[0]).toMatchObject({ usuario_id: ANA, tipo: "automacao_pausada" });
  });

  it("evento com mais de 6 h na fila vira 'ignorado' (atrasado) sem execução", async () => {
    const m = montar();
    m.enfileirar({ ocorrido_em: new Date(T0 - 7 * 3600_000).toISOString() });
    await m.motor.rodar();
    expect(m.t.eventos[0]).toMatchObject({ status: "ignorado", erro: "atrasado" });
    expect(m.t.execucoes).toHaveLength(0);
  });
});

describe("motor: esperas da fila e da execução", () => {
  it("as esperas do evento são [10 s, 30 s, 2 min, 10 min] e a 5ª tentativa vira erro", async () => {
    expect([1, 2, 3, 4, 5].map((n) => esperaDoEvento(n))).toEqual([10_000, 30_000, 120_000, 600_000, null]);
    const m = montar();
    m.banco.lead = async () => {
      throw new Error("rede caiu");
    };
    m.enfileirar();
    const vistas: number[] = [];
    for (let i = 0; i < 4; i++) {
      await m.motor.rodar();
      const e = m.t.eventos[0]!;
      expect(e.status).toBe("pendente");
      const espera = Date.parse(e.disponivel_em) - (T0 + vistas.reduce((a, b) => a + b, 0));
      vistas.push(espera);
      m.avancar(espera);
    }
    expect(vistas).toEqual([10_000, 30_000, 120_000, 600_000]);
    await m.motor.rodar();
    expect(m.t.eventos[0]).toMatchObject({ status: "erro", tentativas: 5 });
  });

  it("esperar: a execução fica 'esperando' até a hora; ao vencer, segue e cria a tarefa", async () => {
    const def = definicao({ passos: [{ id: "e1", tipo: "esperar", quantidade: 1, unidade: "dias", guarda: "nenhuma" }, passoTarefa] });
    const m = montar({ def });
    m.enfileirar();
    await m.motor.rodar();
    const x = m.t.execucoes[0]!;
    expect(x.status).toBe("esperando");
    expect(Date.parse(x.proximo_em)).toBe(T0 + 86_400_000);
    expect(m.t.atividades).toHaveLength(0);

    m.avancar(3600_000);
    await m.motor.rodar();
    expect(m.t.execucoes[0]!.status).toBe("esperando");

    m.avancar(86_400_000);
    await m.motor.rodar();
    expect(m.t.execucoes[0]!.status).toBe("concluida");
    expect(m.t.passos.filter((p) => p.indice === 0).map((p) => p.status)).toEqual(["feito"]);
    expect(m.t.atividades).toHaveLength(1);
  });

  it("esperar com a guarda 'ainda na coluna': o lead saiu de Proposta → a execução é cancelada", async () => {
    const def = definicao({ passos: [{ id: "e1", tipo: "esperar", quantidade: 2, unidade: "horas", guarda: "ainda_na_coluna" }, passoTarefa] });
    const m = montar({ def });
    m.enfileirar();
    await m.motor.rodar();
    m.t.leads[0]!.etapa_id = NOVO;
    m.t.leads[0]!.etapa_desde = new Date(T0 + 3600_000).toISOString();
    m.avancar(3 * 3600_000);
    await m.motor.rodar();
    expect(m.t.execucoes[0]!.status).toBe("cancelada");
    expect(m.t.atividades).toHaveLength(0);
  });

  it("automação pausada segura a execução vencida onde está", async () => {
    const def = definicao({ passos: [{ id: "e1", tipo: "esperar", quantidade: 1, unidade: "horas", guarda: "nenhuma" }, passoTarefa] });
    const m = montar({ def });
    m.enfileirar();
    await m.motor.rodar();
    m.t.automacoes[0]!.status = "pausada";
    m.avancar(2 * 3600_000);
    await m.motor.rodar();
    expect(m.t.execucoes[0]!.status).toBe("esperando");
    expect(m.t.atividades).toHaveLength(0);
  });
});

describe("motor: 'executando' órfã (o servidor caiu no meio do passo)", () => {
  it("ação interna idempotente (criar tarefa) refaz e não duplica: a tarefa já criada vale como feita", async () => {
    const m = montar();
    const x = m.execucao({ status: "em_andamento", passo_atual: 0, terminada_em: null, iniciada_em: new Date(T0 - 60_000).toISOString() });
    m.t.passos.push({ id: 1, execucao_id: x.id, indice: 0, tipo: "criar_tarefa", tentativa: 1, status: "executando", resultado: null, erro_codigo: null, erro: null, erro_detalhe: null, iniciado_em: new Date(T0 - 60_000).toISOString(), terminado_em: null });
    // a tentativa que caiu chegou a gravar a tarefa
    m.t.atividades.push({ id: "70000000-0000-4000-8000-000000000001", empresa_id: EMPRESA, titulo: "Ligar para Maria Souza", descricao: null, status: "pendente", prioridade: 2, vence_em: new Date(T0).toISOString(), responsavel_id: BRUNO, lead_id: LEAD, origem: "automacao", automacao_execucao_id: x.id, automacao_passo: 0, criado_por: ANA });
    await m.motor.rodar();
    expect(m.t.passos.map((p) => [p.tentativa, p.status])).toEqual([
      [1, "falhou"],
      [2, "feito"],
    ]);
    expect(m.t.passos[1]!.resultado).toMatchObject({ ja_existia: true, atividade_id: "70000000-0000-4000-8000-000000000001" });
    expect(m.t.atividades).toHaveLength(1);
    expect(m.t.execucoes[0]!.status).toBe("concluida");
  });

  it("ação externa (webhook) vira 'incerto', não reenvia e a execução ganha o alerta", async () => {
    const passoWebhook: Passo = { id: "w1", tipo: "webhook", url: "https://hooks.exemplo.com.br/recria", campos: ["lead.nome"], tentar_de_novo: true, se_falhar: "parar" };
    const m = montar({ def: definicao({ passos: [passoWebhook] }) });
    const x = m.execucao({ status: "em_andamento", passo_atual: 0, terminada_em: null, iniciada_em: new Date(T0 - 60_000).toISOString() });
    m.t.passos.push({ id: 1, execucao_id: x.id, indice: 0, tipo: "webhook", tentativa: 1, status: "executando", resultado: null, erro_codigo: null, erro: null, erro_detalhe: null, iniciado_em: new Date(T0 - 60_000).toISOString(), terminado_em: null });
    await m.motor.rodar();
    expect(m.t.passos.map((p) => p.status)).toEqual(["incerto"]);
    expect(m.fetchFalso).not.toHaveBeenCalled();
    expect(m.t.execucoes[0]).toMatchObject({ status: "concluida", alerta: true });
  });
});

describe("motor: trava por processo", () => {
  it("duas rodadas ao mesmo tempo não processam o mesmo evento duas vezes", async () => {
    const m = montar();
    m.enfileirar();
    const [a, b] = await Promise.all([m.motor.rodar({ motivo: "a" }), m.motor.rodar({ motivo: "b" })]);
    expect(a.eventos + b.eventos).toBe(1);
    expect(m.t.execucoes).toHaveLength(1);
    expect(m.t.atividades).toHaveLength(1);
  });

  it("sem automacao_controle (antes da migration) a rodada não faz nada", async () => {
    const m = montar();
    m.t.controle = null;
    m.enfileirar();
    const r = await m.motor.rodar();
    expect(r.eventos).toBe(0);
    expect(m.t.eventos[0]!.status).toBe("pendente");
  });
});
