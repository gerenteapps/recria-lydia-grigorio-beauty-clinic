import { describe, expect, it } from "vitest";
import { contarVivosPorBalde, indiceDoBalde, intervaloDoPeriodo, lerPeriodo, somarPorBalde, variacao } from "./periodo";

// Domingo, 06/12/2026, 14:30 em São Paulo (UTC−3, sem horário de verão desde 2019)
const AGORA = new Date("2026-12-06T17:30:00Z");

describe("lerPeriodo", () => {
  it("aceita hoje, 7d, 30d e 90d; o resto cai no padrão (30d, como o workspace do ecomflow)", () => {
    expect(lerPeriodo("hoje")).toBe("hoje");
    expect(lerPeriodo(["90d", "7d"])).toBe("90d");
    expect(lerPeriodo("1a")).toBe("30d");
    expect(lerPeriodo(undefined)).toBe("30d");
  });
});

describe("intervaloDoPeriodo", () => {
  it("Hoje: da meia-noite de São Paulo até agora, em baldes de hora; compara com ontem até a mesma hora", () => {
    const i = intervaloDoPeriodo("hoje", AGORA);
    expect(i.inicio.toISOString()).toBe("2026-12-06T03:00:00.000Z");
    expect(i.fim).toBe(AGORA);
    expect(i.baldes).toHaveLength(15); // 00:00–14:30 → 15 horas começadas
    expect(i.baldes.at(-1)!.fim).toEqual(AGORA);
    expect(i.anteriorInicio.toISOString()).toBe("2026-12-05T03:00:00.000Z");
    expect(i.anteriorFim.toISOString()).toBe("2026-12-05T17:30:00.000Z");
    expect(i.rotulo).toBe("Hoje");
  });

  it("30D: os 30 dias civis até hoje, um balde por dia, e os 30 anteriores para comparar", () => {
    const i = intervaloDoPeriodo("30d", AGORA);
    expect(i.baldes).toHaveLength(30);
    expect(i.inicio.toISOString()).toBe("2026-11-07T03:00:00.000Z");
    expect(i.baldes[0]!.fim.toISOString()).toBe("2026-11-08T03:00:00.000Z");
    expect(i.baldes.at(-1)!.inicio.toISOString()).toBe("2026-12-06T03:00:00.000Z");
    expect(i.anteriorInicio.toISOString()).toBe("2026-10-08T03:00:00.000Z");
    expect(i.anteriorFim).toEqual(i.inicio);
    expect(i.rotulo).toBe("30D");
    expect(i.comparacao).toBe("vs. os 30 dias anteriores");
  });
});

describe("baldes", () => {
  const i = intervaloDoPeriodo("7d", AGORA);
  it("acha o balde do instante (no fuso) e ignora o que está fora", () => {
    expect(indiceDoBalde(i.baldes, "2026-12-06T02:59:00Z")).toBe(5); // 23:59 de sexta em SP
    expect(indiceDoBalde(i.baldes, "2026-12-06T03:00:00Z")).toBe(6);
    expect(indiceDoBalde(i.baldes, "2026-11-20T12:00:00Z")).toBe(-1);
  });
  it("soma por balde e conta quem está vivo no fim de cada um", () => {
    const pagamentos = [
      { em: "2026-12-06T12:00:00Z", v: 9700 },
      { em: "2026-12-06T13:00:00Z", v: 4900 },
      { em: "2026-12-01T12:00:00Z", v: 9700 },
    ];
    const serie = somarPorBalde(pagamentos, i.baldes, (p) => p.em, (p) => p.v);
    expect(serie.at(-1)).toBe(14600);
    expect(serie.reduce((a, b) => a + b, 0)).toBe(24300);
    const vivos = contarVivosPorBalde([{ de: "2026-12-02T12:00:00Z" }, { de: "2026-11-01T12:00:00Z" }], i.baldes, (x, t) => new Date(x.de) <= t);
    expect(vivos[0]).toBe(1);
    expect(vivos.at(-1)).toBe(2);
  });
});

describe("variacao", () => {
  it("percentual com base, absoluta sem base e nula sem comparação", () => {
    expect(variacao(110, 100)).toEqual({ texto: "+10%", direcao: "alta" });
    expect(variacao(99.5, 100)).toEqual({ texto: "−0,5%", direcao: "baixa" });
    expect(variacao(3, 0)).toEqual({ texto: "+3", direcao: "alta" });
    expect(variacao(5, 5)).toEqual({ texto: "0%", direcao: "neutra" });
    expect(variacao(5, null)).toBeNull();
  });
});
