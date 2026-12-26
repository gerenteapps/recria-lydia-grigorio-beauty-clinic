import type { ModuloDoTemplate } from "@/modulos/tipos";
import { kpisDeAssinaturas, ultimosPagamentosDeAssinaturas } from "./kpis";

// Manifesto do módulo Assinaturas, no formato de packages/contratos/src/manifesto.ts
// (cópia em lib/recria/tipos.ts) com os ganchos do Início (D-013: kpis; ultimosPagamentos).
// O shell monta o menu e as permissões a partir dele; a 0007_tarefas_cron (frente 10) agenda o
// que está em `tarefas` (recria-assinaturas, de hora em hora). Sem "server-only" aqui: os
// ganchos usam o cliente que vem no contexto.

export const PERMISSOES_ASSINATURAS = {
  ler: "assinaturas.ler",
  /** Criar e editar planos (produtos com ciclo na AbacatePay): só admin; a RLS confere de novo. */
  plano: "assinaturas.plano.escrever",
  cliente: "assinaturas.cliente.escrever",
  /** "Nova assinatura" (gera o link de pagamento). */
  assinatura: "assinaturas.assinatura.escrever",
  cancelar: "assinaturas.assinatura.cancelar",
} as const;

export const manifestoAssinaturas: ModuloDoTemplate = {
  id: "assinaturas",
  nome: "Assinaturas",
  descricao: "Planos, cobrança por PIX e cartão e acesso liberado sozinho, com AbacatePay.",
  icone: "credit-card",
  rota_base: "/assinaturas",
  ordem: 50,
  itens_de_menu: [
    { rotulo: "Assinaturas", href: "/assinaturas", icone: "credit-card" },
    { rotulo: "Planos", href: "/assinaturas/planos", icone: "package" },
    { rotulo: "Clientes", href: "/assinaturas/clientes", icone: "users" },
    { rotulo: "Cobranças", href: "/assinaturas/cobrancas", icone: "receipt" },
  ],
  permissoes: {
    [PERMISSOES_ASSINATURAS.ler]: ["admin", "membro"],
    [PERMISSOES_ASSINATURAS.plano]: ["admin"],
    [PERMISSOES_ASSINATURAS.cliente]: ["admin", "membro"],
    [PERMISSOES_ASSINATURAS.assinatura]: ["admin", "membro"],
    [PERMISSOES_ASSINATURAS.cancelar]: ["admin"],
  },
  depende_de: ["crm"],
  migrations: ["0006_assinaturas.sql"],
  tarefas: [
    {
      rota: "/api/tarefas/assinaturas",
      cron: "0 * * * *",
      descricao:
        "Conciliação das assinaturas: marca atrasada quem passou de proxima_cobranca_em + 3 dias, encerra as canceladas no fim do ciclo (NEXT_CYCLE) vencidas e, para as pendentes com checkout, pergunta à AbacatePay (subscriptions/list?checkoutId=) se a subs_ já nasceu. Agendado pela 0007_tarefas_cron como recria-assinaturas.",
    },
  ],
  kpis: kpisDeAssinaturas,
  ultimosPagamentos: ultimosPagamentosDeAssinaturas,
};
