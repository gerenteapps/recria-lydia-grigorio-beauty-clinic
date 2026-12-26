// Regras de agenda (tabela regra_agenda) e o cálculo puro de disponibilidade.
// Porte de academy-system/server/lib/agenda/regras.js para TypeScript, sem banco:
// tudo que decide "cabe ou não cabe" está aqui, puro e testável. O banco dá a
// palavra final sobre conflito (trigger fn_sem_conflito_agenda, 23P01); esta
// camada recusa cedo, com mensagem amigável, e sugere horários.
//
// Ausência de linha = REGRA_PADRAO. Uma linha por responsável vence a da empresa.

import {
  FUSO_PADRAO,
  type DiaCivil,
  diaCivilNoFuso,
  diaDaSemanaDoDia,
  diaDaSemanaIso,
  duracaoPt,
  frasePt,
  fusoValido,
  hhmmDeMinutos,
  horaDeParedeMinutos,
  minutosDeHhmm,
  somarDias,
} from "./fuso";

export interface RegraAgenda {
  /** Dias atendidos, ISO (1 = segunda … 7 = domingo). */
  dias_semana: number[];
  /** "08:00" */
  hora_inicio: string;
  /** "18:00" — o compromisso tem de TERMINAR até aqui. */
  hora_fim: string;
  duracao_padrao_min: number;
  /** Respiro entre dois compromissos do mesmo responsável. */
  intervalo_min: number;
  /** Antecedência mínima para marcar. */
  aviso_minimo_min: number;
  fuso: string;
}

export const REGRA_PADRAO: Readonly<RegraAgenda> = Object.freeze({
  dias_semana: [1, 2, 3, 4, 5],
  hora_inicio: "08:00",
  hora_fim: "18:00",
  duracao_padrao_min: 60,
  intervalo_min: 0,
  aviso_minimo_min: 60,
  fuso: FUSO_PADRAO,
});

export const MOTIVOS = ["passado", "aviso_minimo", "dia_nao_atendido", "fora_do_expediente", "duracao_invalida", "conflito"] as const;
export type Motivo = (typeof MOTIVOS)[number];

export interface Intervalo {
  inicio: Date;
  fim: Date;
}

export type Validacao = { ok: true } | { ok: false; motivo: Motivo; mensagem: string };

function inteiroEntre(v: unknown, min: number, max: number, padrao: number): number {
  const n = typeof v === "number" ? Math.trunc(v) : Number.parseInt(String(v ?? ""), 10);
  if (!Number.isFinite(n)) return padrao;
  return Math.min(max, Math.max(min, n));
}

/**
 * Linha do banco (ou objeto solto) → regra válida. Campo ausente/inválido cai no
 * padrão correspondente; horários saem como "HH:MM".
 */
export function normalizarRegra(linha?: Partial<Record<keyof RegraAgenda, unknown>> | null): RegraAgenda {
  const r = linha && typeof linha === "object" ? linha : {};
  const inicio = minutosDeHhmm(r.hora_inicio);
  const fim = minutosDeHhmm(r.hora_fim);
  const horasOk = inicio !== null && fim !== null && fim > inicio;
  const dias = Array.isArray(r.dias_semana)
    ? [...new Set(r.dias_semana.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))].sort((a, b) => a - b)
    : [];
  return {
    dias_semana: dias.length ? dias : [...REGRA_PADRAO.dias_semana],
    hora_inicio: horasOk ? hhmmDeMinutos(inicio) : REGRA_PADRAO.hora_inicio,
    hora_fim: horasOk ? hhmmDeMinutos(fim) : REGRA_PADRAO.hora_fim,
    duracao_padrao_min: inteiroEntre(r.duracao_padrao_min, 15, 480, REGRA_PADRAO.duracao_padrao_min),
    intervalo_min: inteiroEntre(r.intervalo_min, 0, 240, REGRA_PADRAO.intervalo_min),
    aviso_minimo_min: inteiroEntre(r.aviso_minimo_min, 0, 10080, REGRA_PADRAO.aviso_minimo_min),
    fuso: fusoValido(r.fuso) ? r.fuso : REGRA_PADRAO.fuso,
  };
}

// ─── Cálculo puro ───────────────────────────────────────────────────────────

/** Verdadeiro quando o dia (no fuso da regra) está em dias_semana. */
export function ehDiaAtendido(instante: Date, regra: RegraAgenda): boolean {
  return regra.dias_semana.includes(diaDaSemanaIso(instante, regra.fuso));
}

/** Início e fim do expediente naquele dia civil. */
export function janelaDoDia(dia: DiaCivil, regra: RegraAgenda): Intervalo {
  return {
    inicio: horaDeParedeMinutos(dia, minutosDeHhmm(regra.hora_inicio) ?? 0, regra.fuso),
    fim: horaDeParedeMinutos(dia, minutosDeHhmm(regra.hora_fim) ?? 0, regra.fuso),
  };
}

/** Conflito com a lista de ocupados, com o respiro nos dois lados (mesma fórmula do trigger). */
export function temConflito(inicio: Date, fim: Date, ocupados: Intervalo[], intervaloMin = 0): boolean {
  return conflitosCom(inicio, fim, ocupados, intervaloMin).length > 0;
}

export function conflitosCom(inicio: Date, fim: Date, ocupados: Intervalo[], intervaloMin = 0): Intervalo[] {
  const b = Math.max(0, intervaloMin) * 60_000;
  const a = inicio.getTime();
  const z = fim.getTime();
  return ocupados.filter((o) => a < o.fim.getTime() + b && z + b > o.inicio.getTime());
}

/**
 * Por que o horário pedido não vale, ou ok. Ordem: duração, passado, antecedência,
 * dia não atendido, fora do expediente (tem de TERMINAR dentro), conflito com
 * `ocupados` (opcional; o banco confere de novo).
 */
export function validarHorario(regra: RegraAgenda, inicio: Date, fim: Date, agora: Date, ocupados: Intervalo[] = []): Validacao {
  const motivo = motivoInvalido(regra, inicio, fim, agora, ocupados);
  return motivo ? { ok: false, motivo, mensagem: mensagemDoMotivo(motivo, regra, { inicio, fim }) } : { ok: true };
}

export function motivoInvalido(regra: RegraAgenda, inicio: Date, fim: Date, agora: Date, ocupados: Intervalo[] = []): Motivo | null {
  const a = inicio.getTime();
  const z = fim.getTime();
  if (!Number.isFinite(a) || !Number.isFinite(z) || z <= a || z - a > 24 * 3_600_000) return "duracao_invalida";
  if (a < agora.getTime()) return "passado";
  if (a < agora.getTime() + regra.aviso_minimo_min * 60_000) return "aviso_minimo";
  if (!ehDiaAtendido(inicio, regra)) return "dia_nao_atendido";
  const janela = janelaDoDia(diaCivilNoFuso(inicio, regra.fuso), regra);
  if (a < janela.inicio.getTime() || z > janela.fim.getTime()) return "fora_do_expediente";
  if (temConflito(inicio, fim, ocupados, regra.intervalo_min)) return "conflito";
  return null;
}

export interface OpcoesDeGrade {
  agora?: Date;
  duracaoMin?: number;
  /** Passo entre sugestões (min). 60 deixa as sugestões "redondas". */
  passoMin?: number;
  ocupados?: Intervalo[];
  /** Quantas sugestões no total. */
  max?: number;
  /** Quantas por dia. */
  maxPorDia?: number;
  /** Quantos dias olhar à frente a partir de `dia`. */
  diasDeBusca?: number;
}

/**
 * Próximos horários livres a partir do dia pedido: o próprio dia primeiro (até
 * maxPorDia), depois os dias atendidos seguintes, até `max`. Respeita antecedência,
 * dias, expediente (o compromisso termina dentro) e ocupados com o respiro.
 */
export function proximosHorarios(regra: RegraAgenda, dia: Date, opcoes: OpcoesDeGrade = {}): Intervalo[] {
  const agora = opcoes.agora ?? new Date();
  const duracao = Math.max(5, opcoes.duracaoMin ?? regra.duracao_padrao_min) * 60_000;
  const passo = Math.max(5, opcoes.passoMin ?? 60) * 60_000;
  const ocupados = opcoes.ocupados ?? [];
  const max = opcoes.max ?? 5;
  const maxPorDia = opcoes.maxPorDia ?? 3;
  const diasDeBusca = opcoes.diasDeBusca ?? 14;
  const minimo = agora.getTime() + regra.aviso_minimo_min * 60_000;

  const saida: Intervalo[] = [];
  let atual = diaCivilNoFuso(new Date(Math.max(dia.getTime(), agora.getTime())), regra.fuso);
  for (let i = 0; i < diasDeBusca && saida.length < max; i++, atual = somarDias(atual, 1)) {
    if (!regra.dias_semana.includes(diaDaSemanaDoDia(atual, regra.fuso))) continue;
    const janela = janelaDoDia(atual, regra);
    let noDia = 0;
    for (let s = janela.inicio.getTime(); s + duracao <= janela.fim.getTime() && noDia < maxPorDia && saida.length < max; s += passo) {
      if (s < minimo) continue;
      const inicio = new Date(s);
      const fim = new Date(s + duracao);
      if (temConflito(inicio, fim, ocupados, regra.intervalo_min)) continue;
      saida.push({ inicio, fim });
      noDia++;
    }
  }
  return saida;
}

// ─── Textos (pt-BR) ─────────────────────────────────────────────────────────

const NOMES_DIAS: Record<number, string> = { 1: "segunda", 2: "terça", 3: "quarta", 4: "quinta", 5: "sexta", 6: "sábado", 7: "domingo" };

/** "de segunda a sexta" | "segunda, quarta e sexta" | "sábado" */
export function descreverDias(dias: number[]): string {
  const d = [...new Set(dias)].sort((a, b) => a - b);
  if (d.length === 0) return "";
  const contiguo = d.every((v, i) => i === 0 || v === (d[i - 1] ?? 0) + 1);
  if (contiguo && d.length >= 3) return `de ${NOMES_DIAS[d[0] ?? 1]} a ${NOMES_DIAS[d[d.length - 1] ?? 1]}`;
  const nomes = d.map((v) => NOMES_DIAS[v] ?? "");
  return nomes.length === 1 ? (nomes[0] ?? "") : `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
}

/** "De segunda a sexta, das 08:00 às 18:00; compromissos de 1h; 60 min de antecedência." */
export function descreverRegra(regra: RegraAgenda): string {
  const dias = descreverDias(regra.dias_semana);
  const partes = [
    `${dias.charAt(0).toUpperCase()}${dias.slice(1)}, das ${regra.hora_inicio} às ${regra.hora_fim}`,
    `compromissos de ${duracaoPt(regra.duracao_padrao_min)}`,
    regra.aviso_minimo_min ? `${duracaoPt(regra.aviso_minimo_min)} de antecedência` : "sem antecedência mínima",
  ];
  if (regra.intervalo_min) partes.push(`${regra.intervalo_min} min entre compromissos`);
  return `${partes.join("; ")}.`;
}

/** Mensagem pronta para a tela (ou para a IA repetir ao lead). Determinística. */
export function mensagemDoMotivo(motivo: Motivo, regra: RegraAgenda, pedido?: Partial<Intervalo>): string {
  const quando = pedido?.inicio ? frasePt(pedido.inicio, regra.fuso) : "Esse horário";
  const Quando = quando.charAt(0).toUpperCase() + quando.slice(1);
  const expediente = `${descreverDias(regra.dias_semana)}, das ${regra.hora_inicio} às ${regra.hora_fim}`;
  switch (motivo) {
    case "passado":
      return `${Quando} já passou.`;
    case "aviso_minimo":
      return `${Quando} é em cima da hora: precisamos de pelo menos ${duracaoPt(regra.aviso_minimo_min)} de antecedência.`;
    case "dia_nao_atendido":
      return `${Quando} cai num dia sem atendimento (atendemos ${expediente}).`;
    case "fora_do_expediente":
      return `${Quando} fica fora do expediente (atendemos ${expediente}, e o compromisso precisa terminar dentro dele).`;
    case "duracao_invalida":
      return "O fim precisa vir depois do início, e o compromisso não pode passar de 24 horas.";
    case "conflito":
      return `${Quando} já está ocupado${regra.intervalo_min ? ` (a regra pede ${regra.intervalo_min} min entre compromissos)` : ""}.`;
  }
}

/** Opções de duração para a tela: a padrão da regra sempre entra. */
export function opcoesDeDuracao(regra: RegraAgenda): number[] {
  return [...new Set([15, 30, 45, 60, 90, 120, regra.duracao_padrao_min])].sort((a, b) => a - b);
}
