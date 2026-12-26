import { describe, expect, it } from "vitest";
import { emLotes, esperaDaTentativa, esperaDoEvento, eventoAtrasado, REGRAS } from "./fila";

describe("fila", () => {
  it("evento que falhou volta com esperas de 10 s, 30 s, 2 min e 10 min; na 5ª tentativa acaba", () => {
    expect([1, 2, 3, 4].map(esperaDoEvento)).toEqual([10_000, 30_000, 120_000, 600_000]);
    expect(esperaDoEvento(5)).toBeNull();
    expect(REGRAS.tentativasDoEvento).toBe(5);
  });
  it("esperas de um passo seguem a lista da ação e param em maxTentativas", () => {
    const tarefa = { esperas: [30_000, 120_000, 600_000, 1_800_000], maxTentativas: () => 5 };
    expect([1, 2, 3, 4].map((f) => esperaDaTentativa(tarefa, {}, f))).toEqual([30_000, 120_000, 600_000, 1_800_000]);
    expect(esperaDaTentativa(tarefa, {}, 5)).toBeNull();
    const webhookSemRetentar = { esperas: [60_000, 300_000, 900_000], maxTentativas: () => 1 };
    expect(esperaDaTentativa(webhookSemRetentar, {}, 1)).toBeNull();
    expect(esperaDaTentativa({ esperas: [], maxTentativas: () => 3 }, {}, 1)).toBeNull();
  });
  it("evento com mais de 6 h é atrasado; lotes de 5", () => {
    const agora = new Date("2026-12-05T12:00:00.000Z");
    expect(eventoAtrasado("2026-12-05T05:59:00.000Z", agora)).toBe(true);
    expect(eventoAtrasado("2026-12-05T06:01:00.000Z", agora)).toBe(false);
    expect(emLotes([1, 2, 3, 4, 5, 6, 7], 5)).toEqual([[1, 2, 3, 4, 5], [6, 7]]);
  });
});
