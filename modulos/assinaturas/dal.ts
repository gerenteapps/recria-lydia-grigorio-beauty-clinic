import "server-only";
import "@/modulos/assinaturas"; // registra o manifesto (permissões do módulo) antes de qualquer página usar pode()
import { cache } from "react";
import { criarClienteServidor } from "@/lib/supabase/server";
import { lerMrr, lerReceitaDoMes, MRR_ZERO, type ResumoDoMrr } from "./kpis";
import type { Periodicidade, StatusAssinatura, StatusCobranca } from "./status";

// Camada de leitura do módulo. Toda consulta passa pela RLS (cliente do servidor com a
// sessão): a pessoa só vê a própria empresa. Escrita fica em acoes.ts.

export interface Plano {
  id: string;
  empresa_id: string;
  nome: string;
  descricao: string | null;
  preco_centavos: number;
  periodicidade: Periodicidade;
  ativo: boolean;
  abacatepay_produto_id: string | null;
  criado_em: string;
}

export interface Cliente {
  id: string;
  empresa_id: string;
  nome: string;
  email: string | null;
  telefone: string | null;
  documento: string | null;
  lead_id: string | null;
  abacatepay_cliente_id: string | null;
  criado_em: string;
}

export interface Assinatura {
  id: string;
  empresa_id: string;
  cliente_id: string;
  plano_id: string;
  status: StatusAssinatura;
  abacatepay_checkout_id: string | null;
  abacatepay_assinatura_id: string | null;
  url_pagamento: string | null;
  inicio_em: string | null;
  proxima_cobranca_em: string | null;
  cancelada_em: string | null;
  cancel_policy: "NOW" | "NEXT_CYCLE" | null;
  criado_em: string;
  atualizado_em: string;
  cliente: { id: string; nome: string; email: string | null; abacatepay_cliente_id: string | null } | null;
  plano: { id: string; nome: string; preco_centavos: number; periodicidade: Periodicidade } | null;
}

export interface Cobranca {
  id: string;
  assinatura_id: string;
  cliente_id: string | null;
  valor_centavos: number;
  status: StatusCobranca;
  metodo: "pix" | "cartao" | "boleto" | null;
  abacatepay_id: string;
  url_pagamento: string | null;
  pix_qr_code: string | null;
  pix_copia_cola: string | null;
  vence_em: string | null;
  paga_em: string | null;
  criado_em: string;
  cliente: { id: string; nome: string } | null;
}

export interface EventoRecebido {
  id: string;
  id_externo: string;
  tipo: string;
  status: "recebido" | "processado" | "ignorado" | "erro";
  erro: string | null;
  dev_mode: boolean;
  recebido_em: string;
  processado_em: string | null;
}

export type Mrr = ResumoDoMrr;

const COLUNAS_ASSINATURA =
  "id, empresa_id, cliente_id, plano_id, status, abacatepay_checkout_id, abacatepay_assinatura_id, url_pagamento, inicio_em, proxima_cobranca_em, cancelada_em, cancel_policy, criado_em, atualizado_em, cliente:cliente_id (id, nome, email, abacatepay_cliente_id), plano:plano_id (id, nome, preco_centavos, periodicidade)";

export const listarPlanos = cache(async (): Promise<Plano[]> => {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("plano").select("*").order("ativo", { ascending: false }).order("criado_em", { ascending: true });
  return (data ?? []) as Plano[];
});

export async function planoPorId(id: string): Promise<Plano | null> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("plano").select("*").eq("id", id).maybeSingle();
  return (data ?? null) as Plano | null;
}

export const listarClientes = cache(async (busca?: string): Promise<Cliente[]> => {
  const supabase = await criarClienteServidor();
  let consulta = supabase.from("cliente").select("*").order("nome").limit(200);
  const termo = busca?.trim();
  if (termo) consulta = consulta.or(`nome.ilike.%${termo.replace(/[%,()]/g, "")}%,email.ilike.%${termo.replace(/[%,()]/g, "")}%`);
  const { data } = await consulta;
  return (data ?? []) as Cliente[];
});

export async function clientePorId(id: string): Promise<Cliente | null> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("cliente").select("*").eq("id", id).maybeSingle();
  return (data ?? null) as Cliente | null;
}

export async function clientePorEmail(email: string): Promise<Cliente | null> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("cliente").select("*").eq("email", email.trim().toLowerCase()).maybeSingle();
  return (data ?? null) as Cliente | null;
}

export const listarAssinaturas = cache(async (): Promise<Assinatura[]> => {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("assinatura").select(COLUNAS_ASSINATURA).order("criado_em", { ascending: false }).limit(300);
  return (data ?? []) as unknown as Assinatura[];
});

export async function assinaturaPorId(id: string): Promise<Assinatura | null> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("assinatura").select(COLUNAS_ASSINATURA).eq("id", id).maybeSingle();
  return (data ?? null) as unknown as Assinatura | null;
}

/** Pelo bill_… do checkout (a página do ensaio e o retorno da AbacatePay chegam com ele). */
export async function assinaturaPorCheckout(checkoutId: string): Promise<Assinatura | null> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("assinatura").select(COLUNAS_ASSINATURA).eq("abacatepay_checkout_id", checkoutId).maybeSingle();
  return (data ?? null) as unknown as Assinatura | null;
}

export const listarCobrancas = cache(async (limite = 100): Promise<Cobranca[]> => {
  const supabase = await criarClienteServidor();
  const { data } = await supabase
    .from("cobranca")
    .select("id, assinatura_id, cliente_id, valor_centavos, status, metodo, abacatepay_id, url_pagamento, pix_qr_code, pix_copia_cola, vence_em, paga_em, criado_em, cliente:cliente_id (id, nome)")
    .order("criado_em", { ascending: false })
    .limit(limite);
  return (data ?? []) as unknown as Cobranca[];
});

export const mrr = cache(async (): Promise<Mrr> => {
  try {
    return await lerMrr(await criarClienteServidor());
  } catch {
    return MRR_ZERO;
  }
});

/** Soma das cobranças pagas desde o 1º dia do mês (São Paulo), em centavos. */
export const receitaDoMes = cache(async (): Promise<number> => {
  try {
    return await lerReceitaDoMes(await criarClienteServidor());
  } catch {
    return 0;
  }
});

export const eventosRecentes = cache(async (limite = 20): Promise<EventoRecebido[]> => {
  const supabase = await criarClienteServidor();
  const { data } = await supabase
    .from("abacatepay_evento")
    .select("id, id_externo, tipo, status, erro, dev_mode, recebido_em, processado_em")
    .order("recebido_em", { ascending: false })
    .limit(limite);
  return (data ?? []) as EventoRecebido[];
});

/** "Últimos pagamentos" para Configurações e Início (frente 8): as N cobranças mais recentes. */
export const ultimasCobrancas = listarCobrancas;

/** Lead do CRM para preencher o cliente novo (Nova assinatura a partir de um lead: ?lead=<id>). */
export async function leadPorId(id: string): Promise<{ id: string; nome: string; email: string | null; telefone: string | null } | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("lead").select("id, nome, email, telefone").eq("id", id).maybeSingle();
  return (data ?? null) as { id: string; nome: string; email: string | null; telefone: string | null } | null;
}
