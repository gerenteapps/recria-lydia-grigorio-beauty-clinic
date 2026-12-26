import { describe, expect, it } from "vitest";
import { conflitosCom, descreverDias, descreverRegra, mensagemDoMotivo, normalizarRegra, proximosHorarios, REGRA_PADRAO, temConflito, validarHorario } from "./regras";

// Quarta-feira, 10/06/2026, em São Paulo (-03:00, sem horário de verão)
const sp = (hhmm: string, dia = "2026-06-10") => new Date(`${dia}T${hhmm}:00-03:00`);
const agora = sp("07:00"); // cedo no mesmo dia: a antecedência de 60 min não atrapalha os casos das 10h

describe("normalizarRegra", () => {
  it("sem linha cai no padrão (seg–sex, 08–18, 60 min, 60 min de aviso, SP)", () => {
    expect(normalizarRegra(null)).toEqual(REGRA_PADRAO);
    expect(normalizarRegra(undefined)).toEqual(REGRA_PADRAO);
  });

  it("aceita time do banco (\"08:00:00\"), limpa dias repetidos/inválidos e limita os números", () => {
    const r = normalizarRegra({ hora_inicio: "09:00:00", hora_fim: "13:30:00", dias_semana: [2, 2, 9, 0, 6], duracao_padrao_min: 5000, intervalo_min: -5, aviso_minimo_min: "30", fuso: "Lua/Nenhuma" });
    expect(r.hora_inicio).toBe("09:00");
    expect(r.hora_fim).toBe("13:30");
    expect(r.dias_semana).toEqual([2, 6]);
    expect(r.duracao_padrao_min).toBe(480);
    expect(r.intervalo_min).toBe(0);
    expect(r.aviso_minimo_min).toBe(30);
    expect(r.fuso).toBe("America/Sao_Paulo");
  });

  it("horas invertidas voltam ao padrão", () => {
    const r = normalizarRegra({ hora_inicio: "18:00", hora_fim: "08:00" });
    expect([r.hora_inicio, r.hora_fim]).toEqual(["08:00", "18:00"]);
  });
});

describe("validarHorario", () => {
  const regra = { ...REGRA_PADRAO };

  it("aceita um horário dentro do expediente, num dia atendido, com antecedência", () => {
    expect(validarHorario(regra, sp("10:00"), sp("11:00"), agora)).toEqual({ ok: true });
  });

  it("dias: sábado e domingo não são atendidos; com a regra incluindo sábado, passa", () => {
    const sabado = validarHorario(regra, sp("10:00", "2026-06-13"), sp("11:00", "2026-06-13"), agora);
    expect(sabado).toMatchObject({ ok: false, motivo: "dia_nao_atendido" });
    expect(validarHorario({ ...regra, dias_semana: [1, 2, 3, 4, 5, 6] }, sp("10:00", "2026-06-13"), sp("11:00", "2026-06-13"), agora)).toEqual({ ok: true });
  });

  it("dia da semana é o do fuso da regra, não o de UTC (sexta 23:30 em SP = sábado 02:30 UTC)", () => {
    const sextaNoite = new Date("2026-06-13T02:30:00Z"); // sexta 12/06 23:30 em SP
    const regraNoite = { ...regra, hora_inicio: "08:00", hora_fim: "23:59", aviso_minimo_min: 0 };
    expect(validarHorario(regraNoite, sextaNoite, new Date(sextaNoite.getTime() + 15 * 60_000), agora)).toEqual({ ok: true });
  });

  it("horário comercial: começar antes das 08:00 ou terminar depois das 18:00 é fora do expediente", () => {
    expect(validarHorario(regra, sp("07:30"), sp("08:30"), sp("06:00"))).toMatchObject({ ok: false, motivo: "fora_do_expediente" });
    expect(validarHorario(regra, sp("17:30"), sp("18:30"), agora)).toMatchObject({ ok: false, motivo: "fora_do_expediente" });
    expect(validarHorario(regra, sp("17:00"), sp("18:00"), agora)).toEqual({ ok: true });
  });

  it("aviso mínimo: menos de 60 min de antecedência é em cima da hora; passado é passado", () => {
    expect(validarHorario(regra, sp("10:30"), sp("11:30"), sp("10:00"))).toMatchObject({ ok: false, motivo: "aviso_minimo" });
    expect(validarHorario(regra, sp("11:00"), sp("12:00"), sp("10:00"))).toEqual({ ok: true });
    expect(validarHorario(regra, sp("09:00"), sp("10:00"), sp("10:00"))).toMatchObject({ ok: false, motivo: "passado" });
    expect(validarHorario({ ...regra, aviso_minimo_min: 0 }, sp("10:05"), sp("11:00"), sp("10:00"))).toEqual({ ok: true });
  });

  it("duração: fim antes do início ou mais de 24 h é inválido", () => {
    expect(validarHorario(regra, sp("11:00"), sp("10:00"), agora)).toMatchObject({ ok: false, motivo: "duracao_invalida" });
    expect(validarHorario(regra, sp("10:00"), sp("10:00"), agora)).toMatchObject({ ok: false, motivo: "duracao_invalida" });
    expect(validarHorario({ ...regra, hora_fim: "23:59" }, sp("10:00"), sp("11:00", "2026-06-11"), agora)).toMatchObject({ ok: false, motivo: "duracao_invalida" });
  });

  it("intervalo: ocupado das 10 às 11 com 15 min de respiro recusa 11:10 e aceita 11:15", () => {
    const ocupados = [{ inicio: sp("10:00"), fim: sp("11:00") }];
    const comRespiro = { ...regra, intervalo_min: 15 };
    expect(validarHorario(comRespiro, sp("11:10"), sp("12:00"), agora, ocupados)).toMatchObject({ ok: false, motivo: "conflito" });
    expect(validarHorario(comRespiro, sp("11:15"), sp("12:00"), agora, ocupados)).toEqual({ ok: true });
    expect(validarHorario(regra, sp("11:00"), sp("12:00"), agora, ocupados)).toEqual({ ok: true });
    expect(validarHorario(regra, sp("10:30"), sp("11:30"), agora, ocupados)).toMatchObject({ ok: false, motivo: "conflito" });
  });

  it("a mensagem fala o horário em português e explica a regra", () => {
    const r = validarHorario(regra, sp("17:30"), sp("18:30"), agora);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.mensagem).toBe("Quarta, 10/06 às 17:30 fica fora do expediente (atendemos de segunda a sexta, das 08:00 às 18:00, e o compromisso precisa terminar dentro dele).");
    expect(mensagemDoMotivo("aviso_minimo", regra, { inicio: sp("10:30") })).toContain("pelo menos 1h de antecedência");
    expect(mensagemDoMotivo("conflito", { ...regra, intervalo_min: 15 })).toBe("Esse horário já está ocupado (a regra pede 15 min entre compromissos).");
  });
});

describe("temConflito / conflitosCom", () => {
  const ocupados = [
    { inicio: sp("09:00"), fim: sp("10:00") },
    { inicio: sp("14:00"), fim: sp("15:00") },
  ];
  it("intervalos fechados-abertos: encostar não conflita; sobrepor conflita; o respiro alarga os dois lados", () => {
    expect(temConflito(sp("10:00"), sp("11:00"), ocupados)).toBe(false);
    expect(temConflito(sp("09:59"), sp("11:00"), ocupados)).toBe(true);
    expect(temConflito(sp("13:00"), sp("14:00"), ocupados)).toBe(false);
    expect(temConflito(sp("13:00"), sp("14:00"), ocupados, 10)).toBe(true);
    expect(conflitosCom(sp("08:00"), sp("16:00"), ocupados)).toHaveLength(2);
  });
});

describe("proximosHorarios", () => {
  it("sugere horários redondos no dia pedido, pulando ocupados e respeitando a antecedência", () => {
    const regra = { ...REGRA_PADRAO };
    const ocupados = [{ inicio: sp("10:00"), fim: sp("11:00") }];
    const sugestoes = proximosHorarios(regra, sp("08:00"), { agora: sp("08:30"), ocupados, max: 3 });
    expect(sugestoes.map((s) => s.inicio.toISOString())).toEqual([
      sp("11:00").toISOString(), // 08:00 e 09:00 ferem a antecedência (agora 08:30 + 60), 10:00 está ocupado
      sp("12:00").toISOString(),
      sp("13:00").toISOString(),
    ]);
    expect(sugestoes[0]?.fim.toISOString()).toBe(sp("12:00").toISOString());
  });

  it("espalha por dias atendidos (até maxPorDia por dia) e pula o fim de semana", () => {
    const regra = { ...REGRA_PADRAO, hora_inicio: "16:00", hora_fim: "18:00" };
    const sexta = sp("08:00", "2026-06-12");
    const sugestoes = proximosHorarios(regra, sexta, { agora: sp("07:00", "2026-06-12"), max: 4, maxPorDia: 2 });
    expect(sugestoes.map((s) => s.inicio.toISOString())).toEqual([
      sp("16:00", "2026-06-12").toISOString(),
      sp("17:00", "2026-06-12").toISOString(),
      sp("16:00", "2026-06-15").toISOString(), // segunda: sábado e domingo não entram
      sp("17:00", "2026-06-15").toISOString(),
    ]);
  });

  it("a duração padrão da regra manda: com 90 min, o último slot que termina até 18:00 começa 16:30 (passo 30)", () => {
    const regra = { ...REGRA_PADRAO, duracao_padrao_min: 90 };
    const sugestoes = proximosHorarios(regra, sp("08:00"), { agora: sp("06:00"), passoMin: 30, max: 50, maxPorDia: 50, diasDeBusca: 1 });
    const ultimo = sugestoes[sugestoes.length - 1];
    expect(ultimo?.inicio.toISOString()).toBe(sp("16:30").toISOString());
    expect(ultimo?.fim.toISOString()).toBe(sp("18:00").toISOString());
  });
});

describe("textos", () => {
  it("descreve dias contíguos e soltos", () => {
    expect(descreverDias([1, 2, 3, 4, 5])).toBe("de segunda a sexta");
    expect(descreverDias([1, 3, 5])).toBe("segunda, quarta e sexta");
    expect(descreverDias([6])).toBe("sábado");
    expect(descreverDias([])).toBe("");
  });
  it("descreve a regra inteira", () => {
    expect(descreverRegra({ ...REGRA_PADRAO, intervalo_min: 10 })).toBe("De segunda a sexta, das 08:00 às 18:00; compromissos de 1h; 1h de antecedência; 10 min entre compromissos.");
  });
});
