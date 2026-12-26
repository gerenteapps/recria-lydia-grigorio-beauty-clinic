import { describe, expect, it } from "vitest";
import { estadoDaIaNoLead, hrefDoCard, MAXIMO_DE_RESPOSTAS, normalizarRespostas, quemMandou, RESPOSTAS_PADRAO, respostasDaCaixa, rotuloDoDia, voltaDoCard } from "./card";

describe("respostas rápidas", () => {
  it("sem nenhuma gravada, a caixa mostra as padrão", () => {
    expect(respostasDaCaixa([])).toEqual([...RESPOSTAS_PADRAO]);
    expect(respostasDaCaixa(["  ", ""])).toEqual([...RESPOSTAS_PADRAO]);
  });

  it("limpa espaços, corta em 40 letras, tira repetidas (sem ligar para maiúsculas) e para em 12", () => {
    expect(normalizarRespostas(["  Bom   dia ", "bom dia", "x".repeat(50)])).toEqual(["Bom dia", "x".repeat(40)]);
    const muitas = Array.from({ length: 20 }, (_, i) => `Resposta ${i}`);
    expect(normalizarRespostas(muitas)).toHaveLength(MAXIMO_DE_RESPOSTAS);
    expect(respostasDaCaixa(["Pode ser amanhã?"])).toEqual(["Pode ser amanhã?"]);
  });
});

describe("o dia na conversa (Brasília)", () => {
  const agora = new Date("2026-12-10T15:00:00Z"); // 12:00 em Brasília
  it("Hoje, Ontem e dd/mm/aaaa", () => {
    expect(rotuloDoDia("2026-12-10T03:30:00Z", agora)).toBe("Hoje"); // 00:30 de 10/12 em Brasília
    expect(rotuloDoDia("2026-12-10T02:30:00Z", agora)).toBe("Ontem"); // 23:30 de 09/12 em Brasília
    expect(rotuloDoDia("2026-12-08T12:00:00Z", agora)).toBe("08/12/2026");
  });
});

describe("quem mandou", () => {
  const nomes = { u1: "Ana" };
  it("o lead, o celular, a IA, a automação, a pessoa e o evento do card", () => {
    expect(quemMandou({ direcao: "entrada", autor: "lead" }, nomes)).toEqual({ tipo: "lead", rotulo: null });
    expect(quemMandou({ direcao: "saida", autor: "celular" }, nomes).rotulo).toBe("pelo WhatsApp");
    expect(quemMandou({ direcao: "saida", autor: "ia" }, nomes).rotulo).toBe("IA");
    expect(quemMandou({ direcao: "saida", autor: "automacao" }, nomes).rotulo).toBe("Automação");
    expect(quemMandou({ direcao: "saida", autor: "usuario", autor_id: "u1" }, nomes).rotulo).toBe("Ana");
    expect(quemMandou({ direcao: "saida", autor: "usuario", autor_id: "u9" }, nomes).rotulo).toBe("Equipe");
    expect(quemMandou({ direcao: "saida", autor: "sistema" }, nomes).tipo).toBe("sistema");
  });
});

describe("a chave da IA no card", () => {
  const agora = new Date("2026-12-10T15:00:00Z");
  it("empresa desligada vence tudo; depois o contato, a pausa e o ativo", () => {
    expect(estadoDaIaNoLead({ ia_desligada: false }, false, agora)).toEqual({ ligada: false, rotulo: "IA desligada na empresa", curto: "IA desligada" });
    expect(estadoDaIaNoLead({ ia_desligada: true }, true, agora).rotulo).toBe("IA desligada neste contato");
    expect(estadoDaIaNoLead({ ia_pausada_ate: "2026-12-10T16:30:00Z" }, true, agora)).toEqual({ ligada: false, rotulo: "IA pausada até 13:30", curto: "Pausada até 13:30" });
    expect(estadoDaIaNoLead({ ia_pausada_ate: "2026-12-10T14:00:00Z" }, true, agora)).toEqual({ ligada: true, rotulo: "IA ativa", curto: "IA ativa" });
  });
});

describe("o voltar do card", () => {
  it("só aceita caminhos do CRM", () => {
    expect(voltaDoCard("/crm/conversas?filtro=nao-lidas")).toBe("/crm/conversas?filtro=nao-lidas");
    expect(voltaDoCard("/crm?funil=abc")).toBe("/crm?funil=abc");
    for (const ruim of ["https://outro.site", "//outro.site", "/crmx", "/admin", "/crm\\..\\x", "/crm /x", null, "", "/crm/" + "a".repeat(500)]) expect(voltaDoCard(ruim)).toBe("/crm");
  });

  it("o link guarda de onde veio (sem ?volta= quando é o quadro)", () => {
    expect(hrefDoCard("l1")).toBe("/crm/leads/l1");
    expect(hrefDoCard("l1", "/crm")).toBe("/crm/leads/l1");
    expect(hrefDoCard("l1", "/crm/leads?q=ana")).toBe("/crm/leads/l1?volta=%2Fcrm%2Fleads%3Fq%3Dana");
  });
});
