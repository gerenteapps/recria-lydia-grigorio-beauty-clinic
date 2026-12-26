// Automações: o interruptor (automacao_controle), lido a cada rodada do motor.

import type { Controle } from "./tipos";

export function normalizarControle(linha: Record<string, unknown> | null | undefined): Controle | null {
  if (!linha) return null;
  return {
    modo: linha.modo === "real" ? "real" : "simulacao",
    captura_ligada: linha.captura_ligada !== false,
    motor_visto_em: typeof linha.motor_visto_em === "string" ? linha.motor_visto_em : null,
  };
}

/** O motor passou por aqui há menos de 3 minutos? (para o banner da tela) */
export function motorVivo(controle: Controle | null, agora: Date = new Date()): boolean {
  if (!controle?.motor_visto_em) return false;
  const t = Date.parse(controle.motor_visto_em);
  return Number.isFinite(t) && agora.getTime() - t < 3 * 60_000;
}

export const TEXTO_DO_MODO = {
  simulacao: {
    titulo: "Modo simulação",
    texto: "As automações rodam em teste: o histórico mostra o que cada uma faria, sem criar tarefa, aviso ou mudança de verdade.",
  },
  real: {
    titulo: "Modo real",
    texto: "As automações agem de verdade: criam tarefas, avisam, movem leads e chamam outros sistemas.",
  },
} as const;
