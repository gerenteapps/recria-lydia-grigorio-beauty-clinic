import { describe, expect, it } from "vitest";
import { chaveDoDia, diaCivilNoFuso, diaDaChave, diaDaSemanaIso, duracaoPt, formatarDiaLongo, formatarHora, horaDeParede, inicioDaSemana, inicioDoDia, instanteDe, minutosDeHhmm, somarDias } from "./fuso";

describe("fuso", () => {
  it("o dia civil é o de São Paulo: 02:30Z de 05/12 ainda é 04/12 em SP", () => {
    const d = diaCivilNoFuso(new Date("2026-12-05T02:30:00Z"), "America/Sao_Paulo");
    expect(chaveDoDia(d)).toBe("2026-12-04");
    expect(chaveDoDia(diaCivilNoFuso(new Date("2026-12-05T02:30:00Z"), "UTC"))).toBe("2026-12-05");
  });

  it("hora de parede → instante e volta", () => {
    const i = horaDeParede({ ano: 2026, mes: 6, dia: 10 }, "08:00", "America/Sao_Paulo");
    expect(i.toISOString()).toBe("2026-06-10T11:00:00.000Z");
    expect(formatarHora(i, "America/Sao_Paulo")).toBe("08:00");
    expect(inicioDoDia({ ano: 2026, mes: 6, dia: 10 }).toISOString()).toBe("2026-06-10T03:00:00.000Z");
    expect(instanteDe("2026-06-10", "14:30")?.toISOString()).toBe("2026-06-10T17:30:00.000Z");
    expect(instanteDe("2026-13-10", "14:30")).toBeNull();
  });

  it("dia da semana ISO e início da semana", () => {
    expect(diaDaSemanaIso(new Date("2026-06-10T15:00:00Z"))).toBe(3); // quarta
    expect(diaDaSemanaIso(new Date("2026-06-14T02:00:00Z"))).toBe(6); // sábado 23:00 em SP (domingo em UTC)
    expect(chaveDoDia(inicioDaSemana({ ano: 2026, mes: 6, dia: 10 }))).toBe("2026-06-08");
    expect(chaveDoDia(inicioDaSemana({ ano: 2026, mes: 6, dia: 14 }))).toBe("2026-06-08");
  });

  it("somarDias atravessa mês e ano; diaDaChave recusa datas que não existem", () => {
    expect(chaveDoDia(somarDias({ ano: 2026, mes: 12, dia: 30 }, 3))).toBe("2027-01-02");
    expect(diaDaChave("2026-02-31")).toBeNull();
    expect(diaDaChave("2026-02-28")).toEqual({ ano: 2026, mes: 2, dia: 28 });
    expect(diaDaChave("hoje")).toBeNull();
  });

  it("textos", () => {
    expect(minutosDeHhmm("08:30:00")).toBe(510);
    expect(minutosDeHhmm("25:00")).toBeNull();
    expect(duracaoPt(90)).toBe("1h30");
    expect(duracaoPt(45)).toBe("45 min");
    expect(formatarDiaLongo({ ano: 2026, mes: 6, dia: 10 })).toBe("quarta-feira, 10 de junho");
  });
});
