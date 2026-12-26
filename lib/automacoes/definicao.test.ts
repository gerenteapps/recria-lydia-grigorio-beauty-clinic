import { describe, expect, it } from "vitest";
import { definicaoVazia, DefinicaoSchema, emMinutos, errosDe, LIMITES, normalizarDefinicao, problemasDaUrl, problemasDoNome, validarDefinicao } from "./definicao";
import { fraseDaAutomacao, quandoEFaca } from "./frase";
import type { Definicao } from "./tipos";

const PROPOSTA = "e0000000-0000-4000-8000-000000000003";

const completa: Definicao = {
  v: 1,
  gatilho: { tipo: "lead_mudou_coluna", funil_id: null, de: { tipo: "qualquer" }, para: { tipo: "etapas", ids: [PROPOSTA] } },
  condicoes: { op: "and", items: [{ campo: "origem", op: "igual", valor: "site" }] },
  passos: [
    { id: "a", tipo: "esperar", quantidade: 1, unidade: "dias", guarda: "ainda_na_coluna" },
    { id: "b", tipo: "criar_tarefa", titulo: "Ligar para {{lead.nome}}", descricao: "", para: { tipo: "responsavel_do_lead" }, prazo: { quantidade: 2, unidade: "horas" }, se_falhar: "parar" },
  ],
  opcoes: { intervalo_minimo_min: 5, limite_por_hora: 100, se_ja_estiver: "ignorar" },
};

describe("DefinicaoSchema e normalizarDefinicao", () => {
  it("aceita a definição completa e preenche padrões", () => {
    const r = DefinicaoSchema.safeParse({ gatilho: { tipo: "lead_criado" }, passos: [{ id: "x", tipo: "avisar_no_sino" }] });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.gatilho).toEqual({ tipo: "lead_criado", funis: [], origens: [] });
      expect(r.data.passos[0]).toMatchObject({ tipo: "avisar_no_sino", para: [{ tipo: "responsavel_do_lead" }], se_falhar: "parar" });
      expect(r.data.opcoes).toEqual({ intervalo_minimo_min: 5, limite_por_hora: 100, se_ja_estiver: "ignorar" });
    }
  });
  it("normalizar nunca lança: passo estranho some, gatilho inválido vira null", () => {
    const def = normalizarDefinicao({ v: 1, gatilho: { tipo: "venda_registrada" }, passos: [{ id: "x", tipo: "whatsapp_para_lead" }, { id: "y", tipo: "esperar", quantidade: 3, unidade: "horas" }] });
    expect(def.gatilho).toBeNull();
    expect(def.passos).toHaveLength(1);
    expect(def.passos[0]).toMatchObject({ tipo: "esperar", guarda: "nenhuma" });
    expect(normalizarDefinicao(null)).toEqual(definicaoVazia());
    expect(normalizarDefinicao("lixo")).toEqual(definicaoVazia());
  });
});

describe("validarDefinicao", () => {
  it("a completa passa sem erros (um aviso sobre a guarda não é erro)", () => {
    expect(errosDe(validarDefinicao(completa))).toEqual([]);
  });
  it("sem gatilho e sem ação: erros; rascunho tolera gatilho ausente", () => {
    const vazia = definicaoVazia();
    const erros = errosDe(validarDefinicao(vazia)).map((p) => p.caminho);
    expect(erros).toEqual(["gatilho", "passos"]);
    expect(errosDe(validarDefinicao(vazia, { nivel: "rascunho" }))).toEqual([]);
  });
  it("aponta o caminho do passo quebrado e os limites", () => {
    const def: Definicao = {
      ...completa,
      gatilho: { tipo: "parado_na_coluna", funil_id: null, etapas: [], quantidade: 1, unidade: "horas" },
      passos: [
        { id: "a", tipo: "esperar", quantidade: 1, unidade: "minutos", guarda: "nenhuma" },
        { id: "b", tipo: "criar_tarefa", titulo: "  ", descricao: "", para: { tipo: "dono" }, prazo: { quantidade: 1, unidade: "dias" }, se_falhar: "parar" },
        { id: "c", tipo: "mover_lead", funil_id: null, etapa_id: "", se_falhar: "parar" },
        { id: "d", tipo: "webhook", url: "http://localhost:3000/x", campos: [], tentar_de_novo: false, se_falhar: "continuar" },
      ],
    };
    const caminhos = errosDe(validarDefinicao(def)).map((p) => p.caminho);
    expect(caminhos).toEqual(expect.arrayContaining(["gatilho.etapas", "passos.1.titulo", "passos.2.etapa_id", "passos.3.url"]));
    expect(caminhos).not.toContain("passos.0.quantidade");
  });
  it("definição acima de 128 KB é erro; nome curto é erro", () => {
    const grande: Definicao = { ...completa, passos: [{ id: "g", tipo: "criar_tarefa", titulo: "x", descricao: "a".repeat(LIMITES.definicaoBytes), para: { tipo: "dono" }, prazo: { quantidade: 1, unidade: "dias" }, se_falhar: "parar" }] };
    expect(errosDe(validarDefinicao(grande)).some((p) => p.caminho === "definicao")).toBe(true);
    expect(problemasDoNome("ab")[0]?.caminho).toBe("nome");
    expect(problemasDoNome("Proposta enviada")).toEqual([]);
  });
  it("URL do webhook: só https público", () => {
    expect(problemasDaUrl("https://hooks.exemplo.com/a")).toEqual([]);
    expect(problemasDaUrl("http://hooks.exemplo.com/a")).toEqual(["Só endereços https."]);
    expect(problemasDaUrl("https://10.0.0.1/a")).toEqual(["Use um nome de domínio público, não IP nem rede interna."]);
    expect(problemasDaUrl("https://user:senha@hooks.exemplo.com")).toEqual(["Endereço com usuário e senha não é aceito."]);
    expect(problemasDaUrl("")).toEqual(["Digite o endereço (https://…)."]);
  });
  it("emMinutos", () => {
    expect(emMinutos(2, "dias")).toBe(2880);
    expect(emMinutos(3, "horas")).toBe(180);
    expect(emMinutos(1, "semanas")).toBeNaN();
  });
});

describe("frase", () => {
  const nomes = { etapas: new Map([[PROPOSTA, "Proposta"]]), usuarios: new Map([["ana", "Ana Lima"]]) };
  it("Quando X → esperar → criar tarefa", () => {
    expect(fraseDaAutomacao(completa, nomes)).toBe("Quando um lead entrar em Proposta → esperar 1 dia (se ainda estiver na coluna) → criar tarefa para o responsável");
    expect(quandoEFaca(completa, nomes)).toEqual({ quando: "um lead entrar em Proposta", faca: "esperar 1 dia (se ainda estiver na coluna) → criar tarefa para o responsável" });
  });
  it("os outros gatilhos e passos", () => {
    expect(fraseDaAutomacao({ ...completa, gatilho: { tipo: "lead_criado", funis: [], origens: ["site"] }, passos: [{ id: "x", tipo: "avisar_no_sino", para: [{ tipo: "usuario", id: "ana" }], titulo: "t", texto: "", se_falhar: "parar" }] }, nomes)).toBe("Quando um lead novo chegar pela origem site → avisar Ana Lima no sino");
    expect(fraseDaAutomacao({ ...completa, gatilho: { tipo: "parado_na_coluna", funil_id: null, etapas: [PROPOSTA], quantidade: 2, unidade: "dias" }, passos: [{ id: "x", tipo: "mover_lead", funil_id: null, etapa_id: PROPOSTA, se_falhar: "parar" }, { id: "y", tipo: "trocar_responsavel", para: { tipo: "ninguem" }, se_falhar: "parar" }] }, nomes)).toBe("Quando um lead ficar 2 dias parado em Proposta → mover para Proposta → tirar o responsável");
    expect(fraseDaAutomacao({ ...completa, gatilho: { tipo: "agendamento", eventos: ["realizado", "faltou"] }, passos: [{ id: "x", tipo: "webhook", url: "https://hooks.zapier.com/abc", campos: [], tentar_de_novo: false, se_falhar: "parar" }] }, nomes)).toBe("Quando um compromisso for realizado ou o lead faltou → mandar para hooks.zapier.com");
    expect(fraseDaAutomacao({ ...completa, gatilho: { tipo: "responsavel_mudou", para_usuarios: [] }, passos: [] }, nomes)).toBe("Quando o responsável de um lead mudar");
  });
});
