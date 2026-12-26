// Automações: as ações dos passos, por tipo. "esperar" não é ação: o motor cuida.
//
// Cada ação: tipo, externa (fala com fora do sistema), idempotente, esperas (ms antes
// de cada nova tentativa), maxTentativas(passo), preparar(ctx) SÓ LÊ → pular | plano,
// aplicar(plano, ctx) → { resultado } | lança ErroDeAcao.

import type { TipoDePasso } from "../tipos";
import aviso from "./aviso";
import { moverLead, trocarResponsavel } from "./lead";
import tarefa from "./tarefa";
import webhook from "./webhook";
import whatsapp from "./whatsapp";
import type { Acao } from "./comum";

export const ACOES: Partial<Record<TipoDePasso, Acao<unknown>>> = {
  criar_tarefa: tarefa as unknown as Acao<unknown>,
  avisar_no_sino: aviso as unknown as Acao<unknown>,
  enviar_whatsapp: whatsapp as unknown as Acao<unknown>,
  mover_lead: moverLead as unknown as Acao<unknown>,
  trocar_responsavel: trocarResponsavel as unknown as Acao<unknown>,
  webhook: webhook as unknown as Acao<unknown>,
};

export function acaoDoPasso(tipo: string): Acao<unknown> | null {
  return ACOES[tipo as TipoDePasso] ?? null;
}

export type { Acao, ContextoDaAcao, Preparo } from "./comum";
