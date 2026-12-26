// Fuso horário da agenda sem dependência (só Intl). Porte de
// academy-system/server/lib/agenda/tz.js para TypeScript, em pt-BR.
//
// "Hoje", "dia da semana" e "08:00" são sempre no fuso da regra (padrão
// America/Sao_Paulo), nunca em UTC. Os instantes andam como Date (UTC por dentro).

export const FUSO_PADRAO = "America/Sao_Paulo";

/** Dia civil num fuso: mês 1..12. */
export interface DiaCivil {
  ano: number;
  mes: number;
  dia: number;
}

export interface PartesLocais extends DiaCivil {
  hora: number;
  minuto: number;
  segundo: number;
}

const cacheDeFormatadores = new Map<string, Intl.DateTimeFormat>();

function formatador(fuso: string): Intl.DateTimeFormat {
  let f = cacheDeFormatadores.get(fuso);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: fuso,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    cacheDeFormatadores.set(fuso, f);
  }
  return f;
}

/** Verdadeiro quando o Intl reconhece o nome IANA do fuso. */
export function fusoValido(fuso: unknown): fuso is string {
  if (typeof fuso !== "string" || fuso.length < 3) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: fuso });
    return true;
  } catch {
    return false;
  }
}

/** Ano, mês, dia, hora, minuto e segundo "de parede" do instante naquele fuso. */
export function partesNoFuso(instante: Date, fuso = FUSO_PADRAO): PartesLocais {
  const p: Record<string, string> = {};
  for (const parte of formatador(fuso).formatToParts(instante)) p[parte.type] = parte.value;
  const hora = p.hour === "24" ? 0 : Number(p.hour); // o Intl pode emitir "24" à meia-noite
  return { ano: Number(p.year), mes: Number(p.month), dia: Number(p.day), hora, minuto: Number(p.minute), segundo: Number(p.second) };
}

export function diaCivilNoFuso(instante: Date, fuso = FUSO_PADRAO): DiaCivil {
  const { ano, mes, dia } = partesNoFuso(instante, fuso);
  return { ano, mes, dia };
}

/** Deslocamento (min) do fuso naquele instante. São Paulo → -180. */
export function deslocamentoMinutos(instante: Date, fuso = FUSO_PADRAO): number {
  const p = partesNoFuso(instante, fuso);
  const comoUtc = Date.UTC(p.ano, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo);
  return Math.round((comoUtc - instante.getTime()) / 60_000);
}

/**
 * Hora "de parede" (dia civil + hh:mm) no fuso → instante. Funciona para qualquer
 * fuso/horário de verão via Intl (o Brasil não tem mais, mas fica genérico).
 */
export function horaDeParede(dia: DiaCivil, hhmm: string, fuso = FUSO_PADRAO): Date {
  const minutos = minutosDeHhmm(hhmm) ?? 0;
  return horaDeParedeMinutos(dia, minutos, fuso);
}

export function horaDeParedeMinutos(dia: DiaCivil, minutos: number, fuso = FUSO_PADRAO): Date {
  const ingenuo = Date.UTC(dia.ano, dia.mes - 1, dia.dia, Math.floor(minutos / 60), minutos % 60, 0, 0);
  const desloc = deslocamentoMinutos(new Date(ingenuo), fuso);
  // Segunda passada para acertar a borda de mudança de horário
  const tentativa = ingenuo - desloc * 60_000;
  const desloc2 = deslocamentoMinutos(new Date(tentativa), fuso);
  return new Date(ingenuo - desloc2 * 60_000);
}

/** 00:00 local do dia civil. */
export function inicioDoDia(dia: DiaCivil, fuso = FUSO_PADRAO): Date {
  return horaDeParedeMinutos(dia, 0, fuso);
}

/** Meio-dia local: âncora robusta para "o dia seguinte". */
export function meioDia(dia: DiaCivil, fuso = FUSO_PADRAO): Date {
  return horaDeParedeMinutos(dia, 12 * 60, fuso);
}

const DIA_ISO: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/** Dia da semana ISO (1 = segunda … 7 = domingo) do instante no fuso. */
export function diaDaSemanaIso(instante: Date, fuso = FUSO_PADRAO): number {
  const w = new Intl.DateTimeFormat("en-US", { timeZone: fuso, weekday: "short" }).format(instante);
  return DIA_ISO[w] ?? 1;
}

/** Dia da semana ISO de um dia civil (pelo meio-dia local). */
export function diaDaSemanaDoDia(dia: DiaCivil, fuso = FUSO_PADRAO): number {
  return diaDaSemanaIso(meioDia(dia, fuso), fuso);
}

/** Soma dias a um dia civil sem passar por fuso. */
export function somarDias(dia: DiaCivil, n: number): DiaCivil {
  const t = new Date(Date.UTC(dia.ano, dia.mes - 1, dia.dia + n, 12, 0, 0));
  return { ano: t.getUTCFullYear(), mes: t.getUTCMonth() + 1, dia: t.getUTCDate() };
}

/** Segunda-feira da semana do dia civil. */
export function inicioDaSemana(dia: DiaCivil, fuso = FUSO_PADRAO): DiaCivil {
  return somarDias(dia, 1 - diaDaSemanaDoDia(dia, fuso));
}

/** {2026, 6, 10} → "2026-06-10". */
export function chaveDoDia(dia: DiaCivil): string {
  return `${dia.ano}-${String(dia.mes).padStart(2, "0")}-${String(dia.dia).padStart(2, "0")}`;
}

/** "2026-06-10" → dia civil; qualquer outra coisa → null. */
export function diaDaChave(chave: string | null | undefined): DiaCivil | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(chave ?? "").trim());
  if (!m) return null;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const volta = somarDias({ ano, mes, dia }, 0);
  if (volta.ano !== ano || volta.mes !== mes || volta.dia !== dia) return null; // 31/02 etc.
  return { ano, mes, dia };
}

export function mesmoDia(a: DiaCivil, b: DiaCivil): boolean {
  return a.ano === b.ano && a.mes === b.mes && a.dia === b.dia;
}

/** Diferença em dias civis (b - a). */
export function diasEntre(a: DiaCivil, b: DiaCivil): number {
  return Math.round((Date.UTC(b.ano, b.mes - 1, b.dia) - Date.UTC(a.ano, a.mes - 1, a.dia)) / 86_400_000);
}

/** "08:00" | "08:00:00" → 480. Inválido → null. */
export function minutosDeHhmm(hhmm: unknown): number | null {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(String(hhmm ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 24 || mi > 59) return null;
  return h * 60 + mi;
}

/** 480 → "08:00". */
export function hhmmDeMinutos(minutos: number): string {
  const m = Math.max(0, Math.round(minutos));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** "14:00" do instante no fuso. */
export function formatarHora(instante: Date, fuso = FUSO_PADRAO): string {
  const p = partesNoFuso(instante, fuso);
  return `${String(p.hora).padStart(2, "0")}:${String(p.minuto).padStart(2, "0")}`;
}

/** "10/06" */
export function formatarDataCurta(instante: Date, fuso = FUSO_PADRAO): string {
  const p = partesNoFuso(instante, fuso);
  return `${String(p.dia).padStart(2, "0")}/${String(p.mes).padStart(2, "0")}`;
}

const DIAS_PT = ["", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado", "domingo"];
const DIAS_PT_CURTO = ["", "seg", "ter", "qua", "qui", "sex", "sáb", "dom"];
const DIAS_PT_MEDIO = ["", "segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];
const MESES_PT = ["", "janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** Nome do dia ISO: "quarta-feira" | "quarta" (medio) | "qua" (curto). */
export function nomeDoDia(iso: number, forma: "longo" | "medio" | "curto" = "longo"): string {
  const lista = forma === "curto" ? DIAS_PT_CURTO : forma === "medio" ? DIAS_PT_MEDIO : DIAS_PT;
  return lista[iso] ?? "";
}

/** "quarta-feira, 10 de junho" */
export function formatarDiaLongo(dia: DiaCivil, fuso = FUSO_PADRAO): string {
  return `${nomeDoDia(diaDaSemanaDoDia(dia, fuso))}, ${dia.dia} de ${MESES_PT[dia.mes]}`;
}

/** "qua, 10/06" */
export function formatarDiaCurto(dia: DiaCivil, fuso = FUSO_PADRAO): string {
  return `${nomeDoDia(diaDaSemanaDoDia(dia, fuso), "curto")}, ${String(dia.dia).padStart(2, "0")}/${String(dia.mes).padStart(2, "0")}`;
}

/** "quarta, 10/06 às 14:00" — como se fala um horário para alguém. */
export function frasePt(instante: Date, fuso = FUSO_PADRAO): string {
  return `${nomeDoDia(diaDaSemanaIso(instante, fuso), "medio")}, ${formatarDataCurta(instante, fuso)} às ${formatarHora(instante, fuso)}`;
}

/** 90 → "1h30"; 60 → "1h"; 45 → "45 min". */
export function duracaoPt(minutos: number): string {
  const m = Math.max(0, Math.round(Number(minutos) || 0));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}h${String(r).padStart(2, "0")}` : `${h}h`;
}

/** Minutos desde a meia-noite local do instante (para posicionar no dia). */
export function minutosDoDia(instante: Date, fuso = FUSO_PADRAO): number {
  const p = partesNoFuso(instante, fuso);
  return p.hora * 60 + p.minuto;
}

/** Valor para <input type="datetime-local"> no fuso ("2026-06-10T14:00"). */
export function paraInputLocal(instante: Date, fuso = FUSO_PADRAO): string {
  const p = partesNoFuso(instante, fuso);
  return `${chaveDoDia(p)}T${String(p.hora).padStart(2, "0")}:${String(p.minuto).padStart(2, "0")}`;
}

/** "2026-06-10" + "14:00" no fuso → instante; inválido → null. */
export function instanteDe(chaveDia: string, hhmm: string, fuso = FUSO_PADRAO): Date | null {
  const dia = diaDaChave(chaveDia);
  const minutos = minutosDeHhmm(hhmm);
  if (!dia || minutos === null) return null;
  return horaDeParedeMinutos(dia, minutos, fuso);
}
