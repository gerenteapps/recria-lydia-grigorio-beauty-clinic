"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { exigirUsuario, type Usuario } from "@/lib/auth/sessao";
import { pode } from "@/modulos/registro";
import { criarClienteServidor } from "@/lib/supabase/server";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { lerConfig } from "@/lib/recria/config";
import { centavosDoTexto, telefoneLimpo } from "@/lib/utils";
import { clienteAbacatePay, origemDoSistema, SEM_CHAVE, type ClienteConfigurado } from "@/lib/abacatepay/fabrica";
import { mensagemAmigavel } from "@/lib/abacatepay/cliente";
import { ehIdDeEnsaio, eventoDeEnsaio } from "@/lib/abacatepay/ensaio";
import { assinarCorpo } from "@/lib/abacatepay/assinatura";
import { modoDeEnsaio, variavel } from "@/lib/abacatepay/estado";
import "@/modulos/assinaturas"; // registra o manifesto (permissões) mesmo sem o layout ter rodado
import { PERMISSOES_ASSINATURAS } from "./manifest";
import { cicloDoPlano, PERIODICIDADES, type Periodicidade } from "./status";
import { processarComSupabase, registrarComSupabase, segredoDoWebhook, tratarWebhookAbacatePay } from "./webhook";

// Server Actions do módulo Assinaturas. O fluxo "Cobrar":
//   plano → produto com `cycle` (POST /products/create, externalId = plano.id)
//   cliente → POST /customers/create (upsert por taxId → email → cellphone; guardamos o cust_)
//   assinatura pendente (RLS) → POST /subscriptions/create { items:[{id: prod_, quantity:1}],
//     customerId, methods:["PIX","CARD"], externalId = assinatura.id, metadata } → bill_ + url
// Os campos da AbacatePay (prod_, bill_, url) só a chave secreta grava; o resto passa pela RLS.

export type Resultado<T = null> = { ok: true; dados: T; aviso?: string } | { ok: false; erro: string };

export interface LinkGerado {
  assinatura_id: string;
  checkout_id: string;
  url: string;
  br_code: string | null;
  br_code_base64: string | null;
  ensaio: boolean;
  reaproveitado: boolean;
}

const UUID = z.uuid("Escolha da lista.");

const EsquemaPlano = z.object({
  nome: z.string().trim().min(2, "Dê um nome ao plano (2 letras ou mais).").max(60, "Nome com até 60 letras."),
  descricao: z.string().trim().max(200, "Descrição com até 200 letras.").optional(),
  preco: z.union([z.number(), z.string()]),
  periodicidade: z.enum(PERIODICIDADES, "Escolha mensal ou anual."),
});
export type NovoPlano = z.input<typeof EsquemaPlano>;

const EsquemaCliente = z.object({
  nome: z.string().trim().min(2, "Digite o nome do cliente.").max(120, "Nome com até 120 letras."),
  email: z.string().trim().toLowerCase().max(254, "E-mail longo demais.").pipe(z.email("Digite um e-mail válido.")),
  telefone: z.string().trim().max(30).optional(),
  documento: z.string().trim().max(30).optional(),
  lead_id: UUID.nullable().optional(),
});
export type NovoCliente = z.input<typeof EsquemaCliente>;

const EsquemaAssinatura = z.union([
  z.object({ plano_id: UUID, cliente_id: UUID }),
  z.object({ plano_id: UUID, novo_cliente: EsquemaCliente }),
]);
export type NovaAssinatura = z.input<typeof EsquemaAssinatura>;

function mensagemDoZod(erro: z.ZodError): string {
  return erro.issues[0]?.message ?? "Confira os campos.";
}

/** Página pública para onde o pagador volta (o site da empresa, por exemplo). Só https. */
function urlDeRetorno(): string | null {
  const url = variavel("ABACATEPAY_URL_DE_RETORNO");
  return url && /^https:\/\/[^\s]+$/.test(url) ? url.slice(0, 500) : null;
}

function revalidar() {
  revalidatePath("/assinaturas", "layout");
}

async function exigirPermissao(permissao: string): Promise<Usuario | null> {
  const usuario = await exigirUsuario();
  return pode(usuario, permissao) ? usuario : null;
}

const SEM_PERMISSAO = "Você não tem permissão para isso. Peça a um admin.";

/** O id guardado é do mesmo mundo (ensaio × real) do cliente configurado agora? */
function idServe(id: string | null | undefined, conf: ClienteConfigurado): id is string {
  return Boolean(id) && (conf.modo === "ensaio") === ehIdDeEnsaio(id);
}

// ----- planos ------------------------------------------------------------------------------

interface LinhaDoPlano {
  id: string;
  empresa_id: string;
  nome: string;
  descricao: string | null;
  preco_centavos: number;
  periodicidade: Periodicidade;
  ativo: boolean;
  abacatepay_produto_id: string | null;
}

/** Garante o produto com ciclo na AbacatePay e guarda o prod_ no plano (chave secreta). */
async function garantirProduto(plano: LinhaDoPlano, conf: ClienteConfigurado): Promise<Resultado<string>> {
  if (idServe(plano.abacatepay_produto_id, conf)) return { ok: true, dados: plano.abacatepay_produto_id };
  const criado = await conf.cliente.products.create({
    externalId: plano.id,
    name: plano.nome,
    price: plano.preco_centavos,
    currency: "BRL",
    description: plano.descricao ?? undefined,
    cycle: cicloDoPlano(plano.periodicidade),
  });
  let id: string;
  if (criado.success) {
    id = criado.data.id;
  } else {
    // Já existe um produto com este externalId (o prod_ se perdeu do banco): busca e reaproveita
    const achado = await conf.cliente.products.get({ externalId: plano.id });
    if (!achado.success) return { ok: false, erro: mensagemAmigavel(criado) };
    id = achado.data.id;
  }
  const { error } = await criarClienteAdmin().from("plano").update({ abacatepay_produto_id: id }).eq("id", plano.id).eq("empresa_id", plano.empresa_id);
  if (error) return { ok: false, erro: `O produto foi criado na AbacatePay, mas não deu para guardar o id: ${error.message}` };
  return { ok: true, dados: id };
}

export async function criarPlano(entrada: NovoPlano): Promise<Resultado<{ id: string }>> {
  const usuario = await exigirPermissao(PERMISSOES_ASSINATURAS.plano);
  if (!usuario) return { ok: false, erro: SEM_PERMISSAO };
  const lido = EsquemaPlano.safeParse(entrada);
  if (!lido.success) return { ok: false, erro: mensagemDoZod(lido.error) };
  const preco = typeof lido.data.preco === "number" ? Math.round(lido.data.preco) : centavosDoTexto(lido.data.preco);
  if (preco === null || preco < 100) return { ok: false, erro: "Preço mínimo de R$ 1,00 (regra da AbacatePay)." };
  if (preco > 100_000_000) return { ok: false, erro: "Preço alto demais. Confira os zeros." };

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("plano")
    .insert({ nome: lido.data.nome, descricao: lido.data.descricao || null, preco_centavos: preco, periodicidade: lido.data.periodicidade })
    .select("id, empresa_id, nome, descricao, preco_centavos, periodicidade, ativo, abacatepay_produto_id")
    .single();
  if (error || !data) return { ok: false, erro: `Não deu para criar o plano: ${error?.message ?? "sem resposta"}` };
  revalidar();

  // O produto na AbacatePay é melhor esforço aqui: se falhar, nasce no primeiro "Cobrar"
  const conf = clienteAbacatePay();
  if (!conf) return { ok: true, dados: { id: data.id }, aviso: "Plano salvo. Ele vai para a AbacatePay quando a chave estiver configurada." };
  const produto = await garantirProduto(data as LinhaDoPlano, conf);
  if (!produto.ok) return { ok: true, dados: { id: data.id }, aviso: `Plano salvo, mas a AbacatePay não criou o produto agora: ${produto.erro}` };
  return { ok: true, dados: { id: data.id } };
}

/** 1º acesso: cria o plano da `oferta` do recria.config.json (o que o usuário contou à Recr.ia). */
export async function criarPlanoDaOferta(): Promise<Resultado<{ id: string }>> {
  const oferta = lerConfig().oferta;
  if (!oferta) return { ok: false, erro: "Este sistema não tem uma oferta no recria.config.json. Crie o plano à mão." };
  const supabase = await criarClienteServidor();
  const { data: existente } = await supabase
    .from("plano")
    .select("id")
    .eq("nome", oferta.nome_do_plano)
    .eq("preco_centavos", oferta.preco_centavos)
    .eq("periodicidade", oferta.periodicidade)
    .limit(1)
    .maybeSingle();
  if (existente) return { ok: true, dados: { id: existente.id as string }, aviso: "Esse plano já existia." };
  return criarPlano({ nome: oferta.nome_do_plano, descricao: oferta.descricao_curta, preco: oferta.preco_centavos, periodicidade: oferta.periodicidade });
}

export async function alternarPlano(id: string, ativo: boolean): Promise<Resultado> {
  const usuario = await exigirPermissao(PERMISSOES_ASSINATURAS.plano);
  if (!usuario) return { ok: false, erro: SEM_PERMISSAO };
  if (!UUID.safeParse(id).success) return { ok: false, erro: "Plano inválido." };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.from("plano").update({ ativo: Boolean(ativo) }).eq("id", id).select("id");
  if (error) return { ok: false, erro: `Não deu para mudar o plano: ${error.message}` };
  if (!data?.length) return { ok: false, erro: "Plano não encontrado." };
  revalidar();
  return { ok: true, dados: null };
}

// ----- clientes ----------------------------------------------------------------------------

interface LinhaDoCliente {
  id: string;
  empresa_id: string;
  nome: string;
  email: string | null;
  telefone: string | null;
  documento: string | null;
  abacatepay_cliente_id: string | null;
}

const COLUNAS_CLIENTE = "id, empresa_id, nome, email, telefone, documento, abacatepay_cliente_id";

function documentoLimpo(valor: string | undefined): string | null | false {
  const digitos = (valor ?? "").replace(/\D/g, "");
  if (!digitos) return null;
  return digitos.length === 11 || digitos.length === 14 ? digitos : false;
}

/** Upsert do cliente por e-mail dentro da empresa (RLS). Devolve a linha. */
async function salvarCliente(entrada: z.output<typeof EsquemaCliente>): Promise<Resultado<LinhaDoCliente>> {
  const documento = documentoLimpo(entrada.documento);
  if (documento === false) return { ok: false, erro: "CPF com 11 dígitos ou CNPJ com 14." };
  const telefone = entrada.telefone ? telefoneLimpo(entrada.telefone) : null;
  if (entrada.telefone && !telefone) return { ok: false, erro: "Telefone com DDD, só números." };

  const supabase = await criarClienteServidor();
  const { data: existente } = await supabase.from("cliente").select(COLUNAS_CLIENTE).eq("email", entrada.email).maybeSingle();
  if (existente) {
    const mudancas: Record<string, unknown> = {};
    if (entrada.nome && entrada.nome !== existente.nome) mudancas.nome = entrada.nome;
    if (telefone && telefone !== existente.telefone) mudancas.telefone = telefone;
    if (documento && documento !== existente.documento) mudancas.documento = documento;
    if (entrada.lead_id) mudancas.lead_id = entrada.lead_id;
    if (Object.keys(mudancas).length === 0) return { ok: true, dados: existente as LinhaDoCliente };
    const { data, error } = await supabase.from("cliente").update(mudancas).eq("id", existente.id).select(COLUNAS_CLIENTE).single();
    if (error || !data) return { ok: false, erro: `Não deu para atualizar o cliente: ${error?.message ?? "sem resposta"}` };
    return { ok: true, dados: data as LinhaDoCliente };
  }
  const { data, error } = await supabase
    .from("cliente")
    .insert({ nome: entrada.nome, email: entrada.email, telefone, documento, lead_id: entrada.lead_id ?? null })
    .select(COLUNAS_CLIENTE)
    .single();
  if (error || !data) return { ok: false, erro: `Não deu para salvar o cliente: ${error?.message ?? "sem resposta"}` };
  return { ok: true, dados: data as LinhaDoCliente };
}

/** Garante o cust_ na AbacatePay (upsert dela) e guarda no cliente. */
async function garantirClienteAbacatePay(cliente: LinhaDoCliente, conf: ClienteConfigurado): Promise<Resultado<string>> {
  if (idServe(cliente.abacatepay_cliente_id, conf)) return { ok: true, dados: cliente.abacatepay_cliente_id };
  if (!cliente.email) return { ok: false, erro: "Cadastre o e-mail do cliente: a AbacatePay exige." };
  const metadata = { cliente_id: cliente.id };
  let criado = await conf.cliente.customers.create({
    email: cliente.email,
    name: cliente.nome,
    cellphone: cliente.telefone ?? undefined,
    taxId: cliente.documento ?? undefined,
    metadata,
  });
  // Formato de telefone/documento recusado: tenta só com e-mail e nome (o mínimo da API)
  if (!criado.success && criado.codigo === "entrada_invalida" && (cliente.telefone || cliente.documento)) {
    criado = await conf.cliente.customers.create({ email: cliente.email, name: cliente.nome, metadata });
  }
  if (!criado.success) return { ok: false, erro: mensagemAmigavel(criado) };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("cliente").update({ abacatepay_cliente_id: criado.data.id }).eq("id", cliente.id);
  if (error) return { ok: false, erro: `O cliente foi criado na AbacatePay, mas não deu para guardar o id: ${error.message}` };
  return { ok: true, dados: criado.data.id };
}

export async function criarCliente(entrada: NovoCliente): Promise<Resultado<{ id: string }>> {
  const usuario = await exigirPermissao(PERMISSOES_ASSINATURAS.cliente);
  if (!usuario) return { ok: false, erro: SEM_PERMISSAO };
  const lido = EsquemaCliente.safeParse(entrada);
  if (!lido.success) return { ok: false, erro: mensagemDoZod(lido.error) };
  const salvo = await salvarCliente(lido.data);
  if (!salvo.ok) return salvo;
  revalidar();
  const conf = clienteAbacatePay();
  if (!conf) return { ok: true, dados: { id: salvo.dados.id } };
  const remoto = await garantirClienteAbacatePay(salvo.dados, conf);
  if (!remoto.ok) return { ok: true, dados: { id: salvo.dados.id }, aviso: `Cliente salvo, mas a AbacatePay não o cadastrou agora: ${remoto.erro}` };
  return { ok: true, dados: { id: salvo.dados.id } };
}

// ----- assinaturas -------------------------------------------------------------------------

/** "Cobrar": produto → cliente → subscriptions/create → link do checkout. */
export async function criarAssinatura(entrada: NovaAssinatura): Promise<Resultado<LinkGerado>> {
  const usuario = await exigirPermissao(PERMISSOES_ASSINATURAS.assinatura);
  if (!usuario) return { ok: false, erro: SEM_PERMISSAO };
  const lido = EsquemaAssinatura.safeParse(entrada);
  if (!lido.success) return { ok: false, erro: mensagemDoZod(lido.error) };
  const conf = clienteAbacatePay();
  if (!conf) return { ok: false, erro: SEM_CHAVE };

  const supabase = await criarClienteServidor();
  const { data: plano } = await supabase
    .from("plano")
    .select("id, empresa_id, nome, descricao, preco_centavos, periodicidade, ativo, abacatepay_produto_id")
    .eq("id", lido.data.plano_id)
    .maybeSingle();
  if (!plano) return { ok: false, erro: "Plano não encontrado." };
  if (!plano.ativo) return { ok: false, erro: "Este plano está desativado. Ative em Planos ou escolha outro." };

  let cliente: LinhaDoCliente;
  if ("novo_cliente" in lido.data) {
    const salvo = await salvarCliente(lido.data.novo_cliente);
    if (!salvo.ok) return salvo;
    cliente = salvo.dados;
  } else {
    const { data } = await supabase.from("cliente").select(COLUNAS_CLIENTE).eq("id", lido.data.cliente_id).maybeSingle();
    if (!data) return { ok: false, erro: "Cliente não encontrado." };
    cliente = data as LinhaDoCliente;
  }

  const produto = await garantirProduto(plano as LinhaDoPlano, conf);
  if (!produto.ok) return produto;
  const clienteRemoto = await garantirClienteAbacatePay(cliente, conf);
  if (!clienteRemoto.ok) return clienteRemoto;

  // Uma pendente do mesmo cliente × plano é reaproveitada (o externalId é idempotente na AbacatePay)
  const { data: pendente } = await supabase
    .from("assinatura")
    .select("id, abacatepay_checkout_id, url_pagamento")
    .eq("cliente_id", cliente.id)
    .eq("plano_id", plano.id)
    .eq("status", "pendente")
    .order("criado_em", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (pendente?.url_pagamento && idServe(pendente.abacatepay_checkout_id, conf)) {
    revalidar();
    return {
      ok: true,
      dados: { assinatura_id: pendente.id, checkout_id: pendente.abacatepay_checkout_id, url: pendente.url_pagamento, br_code: null, br_code_base64: null, ensaio: conf.modo === "ensaio", reaproveitado: true },
      aviso: "Já havia um link pendente para este cliente neste plano: é o mesmo.",
    };
  }

  let assinaturaId: string;
  let criadaAgora = false;
  if (pendente) {
    assinaturaId = pendente.id;
  } else {
    const { data: nova, error } = await supabase.from("assinatura").insert({ cliente_id: cliente.id, plano_id: plano.id }).select("id").single();
    if (error || !nova) return { ok: false, erro: `Não deu para criar a assinatura: ${error?.message ?? "sem resposta"}` };
    assinaturaId = nova.id;
    criadaAgora = true;
  }

  const retorno = urlDeRetorno();
  const cobranca = await conf.cliente.subscriptions.create({
    items: [{ id: produto.dados, quantity: 1 }],
    customerId: clienteRemoto.dados,
    methods: ["PIX", "CARD"],
    externalId: assinaturaId,
    // Quem abre o checkout é o cliente final, que não entra no sistema: sem uma página pública
    // de retorno (ABACATEPAY_URL_DE_RETORNO), fica a tela de confirmação da própria AbacatePay.
    ...(retorno ? { returnUrl: retorno, completionUrl: retorno } : {}),
    metadata: { empresa_id: plano.empresa_id, assinatura_id: assinaturaId, plano_id: plano.id, cliente_id: cliente.id, preco_centavos: plano.preco_centavos },
  });
  const admin = criarClienteAdmin();
  if (!cobranca.success || !cobranca.data.url) {
    if (criadaAgora) await admin.from("assinatura").delete().eq("id", assinaturaId).eq("status", "pendente").is("abacatepay_checkout_id", null);
    return { ok: false, erro: cobranca.success ? "A AbacatePay não devolveu o link do checkout. Tente de novo." : mensagemAmigavel(cobranca) };
  }
  const bill = cobranca.data;
  const url = bill.url as string;
  const { error: erroGravar } = await admin
    .from("assinatura")
    .update({ abacatepay_checkout_id: bill.id, url_pagamento: url.slice(0, 500) })
    .eq("id", assinaturaId)
    .eq("empresa_id", plano.empresa_id);
  if (erroGravar) return { ok: false, erro: `O link foi criado, mas não deu para guardar: ${erroGravar.message}` };

  revalidar();
  return {
    ok: true,
    dados: {
      assinatura_id: assinaturaId,
      checkout_id: bill.id,
      url,
      br_code: bill.brCode ?? null,
      br_code_base64: bill.brCodeBase64 ?? null,
      ensaio: conf.modo === "ensaio",
      reaproveitado: !criadaAgora,
    },
  };
}

/** Cancela já (subscriptions/cancel é imediato e irreversível) e marca cancelada aqui. */
export async function cancelarAssinatura(id: string): Promise<Resultado> {
  const usuario = await exigirPermissao(PERMISSOES_ASSINATURAS.cancelar);
  if (!usuario) return { ok: false, erro: SEM_PERMISSAO };
  if (!UUID.safeParse(id).success) return { ok: false, erro: "Assinatura inválida." };
  const supabase = await criarClienteServidor();
  const { data: atual } = await supabase.from("assinatura").select("id, status, abacatepay_assinatura_id").eq("id", id).maybeSingle();
  if (!atual) return { ok: false, erro: "Assinatura não encontrada." };
  if (atual.status === "cancelada" || atual.status === "encerrada") return { ok: true, dados: null };

  const conf = clienteAbacatePay();
  if (atual.abacatepay_assinatura_id) {
    if (!conf) return { ok: false, erro: SEM_CHAVE };
    if (idServe(atual.abacatepay_assinatura_id, conf)) {
      const r = await conf.cliente.subscriptions.cancel({ id: atual.abacatepay_assinatura_id });
      if (!r.success && r.codigo !== "nao_encontrado") return { ok: false, erro: mensagemAmigavel(r) };
    }
  }
  const { error } = await criarClienteAdmin().rpc("cancelar_assinatura", { p_assinatura_id: id, p_policy: "NOW", p_motivo: "cancelada no sistema" });
  if (error) return { ok: false, erro: `A AbacatePay cancelou, mas não deu para marcar aqui: ${error.message}` };
  revalidar();
  return { ok: true, dados: null };
}

/** Portal do assinante (ver pagamentos, trocar cartão, cancelar no fim do ciclo). Só depois do 1º pagamento. */
export async function abrirPortal(id: string): Promise<Resultado<{ url: string }>> {
  const usuario = await exigirPermissao(PERMISSOES_ASSINATURAS.ler);
  if (!usuario) return { ok: false, erro: SEM_PERMISSAO };
  if (!UUID.safeParse(id).success) return { ok: false, erro: "Assinatura inválida." };
  const conf = clienteAbacatePay();
  if (!conf) return { ok: false, erro: SEM_CHAVE };
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("assinatura").select("id, status, abacatepay_checkout_id, cliente:cliente_id (abacatepay_cliente_id)").eq("id", id).maybeSingle();
  const linha = data as { status: string; abacatepay_checkout_id: string | null; cliente: { abacatepay_cliente_id: string | null } | null } | null;
  if (!linha) return { ok: false, erro: "Assinatura não encontrada." };
  const customerId = linha.cliente?.abacatepay_cliente_id;
  if (!linha.abacatepay_checkout_id || !customerId || linha.status === "pendente") return { ok: false, erro: "O portal abre depois do primeiro pagamento." };
  const r = await conf.cliente.customerPortal.create({ customerId, checkoutId: linha.abacatepay_checkout_id });
  if (!r.success) return { ok: false, erro: mensagemAmigavel(r) };
  return { ok: true, dados: { url: r.data.url } };
}

// ----- ensaio ------------------------------------------------------------------------------

/**
 * Botão "Simular pagamento" de /assinaturas/ensaio/[bill] (só com ABACATEPAY_MODO=ensaio):
 * monta um subscription.completed no formato real, assina como a AbacatePay e entrega ao
 * mesmo tratador da rota /api/webhooks/abacatepay, em modo síncrono.
 */
export async function simularPagamentoDeEnsaio(checkoutId: string): Promise<Resultado<{ situacao: string; duplicado: boolean }>> {
  if (!modoDeEnsaio()) return { ok: false, erro: "O ensaio está desligado (ABACATEPAY_MODO=ensaio)." };
  await exigirUsuario();
  if (!/^bill_ensaio_[0-9a-f]{12}$/.test(checkoutId)) return { ok: false, erro: "Checkout de ensaio inválido." };
  const supabase = await criarClienteServidor();
  const { data } = await supabase
    .from("assinatura")
    .select("id, empresa_id, cliente:cliente_id (nome, email, abacatepay_cliente_id), plano:plano_id (preco_centavos, periodicidade)")
    .eq("abacatepay_checkout_id", checkoutId)
    .maybeSingle();
  const linha = data as {
    id: string;
    empresa_id: string;
    cliente: { nome: string; email: string | null; abacatepay_cliente_id: string | null } | null;
    plano: { preco_centavos: number; periodicidade: Periodicidade } | null;
  } | null;
  if (!linha || !linha.plano) return { ok: false, erro: "Não achei a assinatura deste checkout." };

  const corpo = JSON.stringify(
    eventoDeEnsaio({
      assinaturaId: linha.id,
      checkoutId,
      valorCentavos: linha.plano.preco_centavos,
      ciclo: cicloDoPlano(linha.plano.periodicidade),
      clienteId: linha.cliente?.abacatepay_cliente_id ?? null,
      clienteNome: linha.cliente?.nome ?? null,
      clienteEmail: linha.cliente?.email ?? null,
      metadata: { empresa_id: linha.empresa_id, assinatura_id: linha.id },
    }),
  );
  const segredo = segredoDoWebhook() ?? "";
  const chavePublica = variavel("ABACATEPAY_CHAVE_PUBLICA");
  const cabecalhos: Record<string, string> = { "content-type": "application/json", "x-webhook-secret": segredo, "user-agent": "AbacatePay/ensaio" };
  if (chavePublica) cabecalhos["x-webhook-signature"] = assinarCorpo(corpo, chavePublica);
  const pedido = new Request(`${origemDoSistema()}/api/webhooks/abacatepay`, { method: "POST", headers: cabecalhos, body: corpo });

  const admin = criarClienteAdmin();
  const resposta = await tratarWebhookAbacatePay(pedido, {
    env: { ...process.env, WEBHOOKS_SINCRONO: "1" },
    registrar: registrarComSupabase(admin),
    processar: processarComSupabase(admin),
  });
  const json = (await resposta.json().catch(() => ({}))) as { ok?: boolean; situacao?: string; duplicado?: boolean; detalhe?: string; erro?: string };
  if (!resposta.ok || !json.ok) return { ok: false, erro: `O webhook respondeu ${resposta.status}: ${json.erro ?? json.detalhe ?? "sem detalhe"}` };
  if (json.situacao === "erro") return { ok: false, erro: `O webhook registrou, mas não aplicou: ${json.detalhe ?? "sem detalhe"}` };
  revalidar();
  return { ok: true, dados: { situacao: json.situacao ?? "processado", duplicado: json.duplicado === true } };
}
