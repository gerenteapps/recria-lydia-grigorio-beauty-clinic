// Vocabulário do módulo (puro: serve ao servidor, aos componentes de cliente e aos testes).
import { moeda } from "@/lib/utils";

export const STATUS_ASSINATURA = ["pendente", "ativa", "atrasada", "cancelada", "encerrada"] as const;
export type StatusAssinatura = (typeof STATUS_ASSINATURA)[number];

export const STATUS_COBRANCA = ["pendente", "paga", "vencida", "cancelada", "reembolsada"] as const;
export type StatusCobranca = (typeof STATUS_COBRANCA)[number];

export const PERIODICIDADES = ["mensal", "anual"] as const;
export type Periodicidade = (typeof PERIODICIDADES)[number];

/** Cor da pílula: só nomes de variáveis do tema (--sucesso, --aviso, --destructive, --info), nunca hex. */
export type Tom = "sucesso" | "aviso" | "erro" | "info" | "neutro";

export const ROTULO_DA_ASSINATURA: Record<StatusAssinatura, string> = {
  pendente: "Pendente",
  ativa: "Ativa",
  atrasada: "Atrasada",
  cancelada: "Cancelada",
  encerrada: "Encerrada",
};

export const TOM_DA_ASSINATURA: Record<StatusAssinatura, Tom> = {
  pendente: "aviso",
  ativa: "sucesso",
  atrasada: "erro",
  cancelada: "neutro",
  encerrada: "neutro",
};

export const ROTULO_DA_COBRANCA: Record<StatusCobranca, string> = {
  pendente: "Pendente",
  paga: "Paga",
  vencida: "Vencida",
  cancelada: "Cancelada",
  reembolsada: "Reembolsada",
};

export const TOM_DA_COBRANCA: Record<StatusCobranca, Tom> = {
  pendente: "aviso",
  paga: "sucesso",
  vencida: "erro",
  cancelada: "neutro",
  reembolsada: "info",
};

export const ROTULO_DO_METODO: Record<string, string> = {
  pix: "PIX",
  cartao: "Cartão",
  boleto: "Boleto",
};

export const ROTULO_DA_PERIODICIDADE: Record<Periodicidade, string> = {
  mensal: "por mês",
  anual: "por ano",
};

/** Periodicidade do plano → `cycle` do produto na AbacatePay. */
export function cicloDoPlano(periodicidade: Periodicidade): "MONTHLY" | "ANNUALLY" {
  return periodicidade === "anual" ? "ANNUALLY" : "MONTHLY";
}

/** Nome amigável do evento do webhook, para a lista "Eventos recebidos". */
export const ROTULO_DO_EVENTO: Record<string, string> = {
  "subscription.completed": "Assinatura paga",
  "subscription.renewed": "Assinatura renovada",
  "subscription.trial_started": "Período de teste iniciado",
  "subscription.payment_failed": "Pagamento falhou",
  "subscription.cancelled": "Assinatura cancelada",
  "subscription.plan_changed": "Plano trocado",
  "checkout.completed": "Checkout pago",
  "checkout.refunded": "Checkout estornado",
  "billing.paid": "Cobrança paga (v1)",
};

export const ROTULO_DO_STATUS_DO_EVENTO: Record<string, string> = {
  recebido: "Recebido",
  processado: "Processado",
  ignorado: "Ignorado",
  erro: "Erro",
};

export const TOM_DO_STATUS_DO_EVENTO: Record<string, Tom> = {
  recebido: "aviso",
  processado: "sucesso",
  ignorado: "neutro",
  erro: "erro",
};

/** Mantém o acesso? ativa e atrasada sim; cancelada no fim do ciclo também, até a próxima cobrança. */
export function temAcesso(status: StatusAssinatura): boolean {
  return status === "ativa" || status === "atrasada";
}

/** "R$ 97,00 por mês" */
export function precoDoPlano(plano: { preco_centavos: number; periodicidade: Periodicidade }): string {
  return `${moeda(plano.preco_centavos)} ${ROTULO_DA_PERIODICIDADE[plano.periodicidade] ?? ""}`.trim();
}

/** Valor mensal equivalente (anual ÷ 12), como a v_mrr soma. */
export function mensalEquivalente(plano: { preco_centavos: number; periodicidade: Periodicidade }): number {
  return plano.periodicidade === "anual" ? Math.round(plano.preco_centavos / 12) : plano.preco_centavos;
}
