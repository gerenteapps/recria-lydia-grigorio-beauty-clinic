import { describe, expect, it } from "vitest";
import { agrupar, grupoDe, prazoHoje, rotuloDoPrazo, type AtividadeAgrupavel } from "./agrupar";

const FUSO = "America/Sao_Paulo";
const base = (parcial: Partial<AtividadeAgrupavel> & { id: string }): AtividadeAgrupavel => ({ status: "pendente", vence_em: null, prioridade: 3, ...parcial });

describe("agrupar (fuso America/Sao_Paulo)", () => {
  // 05/12 02:30Z = 04/12 23:30 em SP: "hoje" ainda é 04/12
  const agora = new Date("2026-12-05T02:30:00Z");

  it("perto da meia-noite: vence às 22:00 de SP é hoje; 00:30 de SP (já 05/12) é próxima; 23:59 de ontem é atrasada", () => {
    const g = agrupar(
      [
        base({ id: "hoje-22h", vence_em: "2026-12-05T01:00:00Z" }), // 04/12 22:00 SP
        base({ id: "amanha-0030", vence_em: "2026-12-05T03:30:00Z" }), // 05/12 00:30 SP
        base({ id: "ontem", vence_em: "2026-12-04T02:59:00Z" }), // 03/12 23:59 SP
        base({ id: "hoje-mais-tarde", vence_em: "2026-12-05T02:50:00Z" }), // 04/12 23:50 SP (daqui a 20 min)
      ],
      agora,
      FUSO,
    );
    expect(g.hoje.map((a) => a.id)).toEqual(["hoje-22h", "hoje-mais-tarde"]);
    expect(g.proximas.map((a) => a.id)).toEqual(["amanha-0030"]);
    expect(g.atrasadas.map((a) => a.id)).toEqual(["ontem"]);
  });

  it("em UTC o mesmo instante já seria outro dia", () => {
    expect(grupoDe(base({ id: "x", vence_em: "2026-12-05T01:00:00Z" }), { ano: 2026, mes: 12, dia: 5 }, "UTC")).toBe("hoje");
    expect(grupoDe(base({ id: "x", vence_em: "2026-12-05T01:00:00Z" }), { ano: 2026, mes: 12, dia: 4 }, FUSO)).toBe("hoje");
  });

  it("vencida mais cedo hoje continua em Hoje (o prazo é por dia); sem prazo também é Hoje", () => {
    const meioDia = new Date("2026-12-04T15:00:00Z"); // 12:00 SP
    const g = agrupar([base({ id: "manha", vence_em: "2026-12-04T12:00:00Z" }), base({ id: "sem-prazo" })], meioDia, FUSO);
    expect(g.hoje.map((a) => a.id)).toEqual(["manha", "sem-prazo"]);
    expect(g.atrasadas).toEqual([]);
  });

  it("ordena: Hoje por prioridade e prazo; Atrasadas e Próximas por prazo; Feitas da mais recente; canceladas somem", () => {
    const g = agrupar(
      [
        base({ id: "hoje-normal", vence_em: "2026-12-04T20:00:00Z", prioridade: 3 }),
        base({ id: "hoje-urgente", vence_em: "2026-12-04T22:00:00Z", prioridade: 1 }),
        base({ id: "hoje-normal-cedo", vence_em: "2026-12-04T13:00:00Z", prioridade: 3 }),
        base({ id: "atrasada-2", vence_em: "2026-12-02T12:00:00Z" }),
        base({ id: "atrasada-1", vence_em: "2026-11-20T12:00:00Z" }),
        base({ id: "prox-2", vence_em: "2026-12-10T12:00:00Z" }),
        base({ id: "prox-1", vence_em: "2026-12-06T12:00:00Z" }),
        base({ id: "feita-velha", status: "feita", concluida_em: "2026-12-01T12:00:00Z" }),
        base({ id: "feita-nova", status: "feita", concluida_em: "2026-12-04T12:00:00Z" }),
        base({ id: "cancelada", status: "cancelada" }),
      ],
      agora,
      FUSO,
    );
    expect(g.hoje.map((a) => a.id)).toEqual(["hoje-urgente", "hoje-normal-cedo", "hoje-normal"]);
    expect(g.atrasadas.map((a) => a.id)).toEqual(["atrasada-1", "atrasada-2"]);
    expect(g.proximas.map((a) => a.id)).toEqual(["prox-1", "prox-2"]);
    expect(g.feitas.map((a) => a.id)).toEqual(["feita-nova", "feita-velha"]);
    expect([...g.hoje, ...g.atrasadas, ...g.proximas, ...g.feitas].some((a) => a.id === "cancelada")).toBe(false);
  });
});

describe("prazoHoje e rotuloDoPrazo", () => {
  it("prazo padrão da adição rápida é hoje às 18:00 em SP, mesmo quando em UTC já é amanhã", () => {
    expect(prazoHoje(new Date("2026-12-05T02:30:00Z"), FUSO).toISOString()).toBe("2026-12-04T21:00:00.000Z");
  });
  it("rótulos", () => {
    const agora = new Date("2026-12-04T15:00:00Z");
    expect(rotuloDoPrazo("2026-12-04T21:00:00Z", agora, FUSO)).toBe("Hoje, 18:00");
    expect(rotuloDoPrazo("2026-12-05T12:00:00Z", agora, FUSO)).toBe("Amanhã, 09:00");
    expect(rotuloDoPrazo("2026-12-03T12:00:00Z", agora, FUSO)).toBe("Ontem");
    expect(rotuloDoPrazo("2026-12-01T12:00:00Z", agora, FUSO)).toBe("há 3 dias");
    expect(rotuloDoPrazo("2026-12-20T12:00:00Z", agora, FUSO)).toBe("20/12");
    expect(rotuloDoPrazo(null, agora, FUSO)).toBe("Sem prazo");
  });
});
