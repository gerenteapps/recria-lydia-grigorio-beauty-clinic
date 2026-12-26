import type { SupabaseClient } from "@supabase/supabase-js";
import { hashDoCorpo, segredoIgual, verificarAssinatura } from "@/lib/abacatepay/assinatura";
import { estadoDaIntegracao, modoDeEnsaio, variavel, type Env } from "@/lib/abacatepay/estado";
import { normalizar } from "@/lib/abacatepay/normalizar";
import type { EventoNormalizado } from "@/lib/abacatepay/tipos";
import { moeda } from "@/lib/utils";

// Webhook da AbacatePay do sistema gerado. Regras de resposta (a AbacatePay retenta em
// 5xx/408/429 e DESATIVA o webhook em 410 — nunca devolva 410):
//   503 sem ABACATEPAY_WEBHOOK_SEGREDO (antes de ler o corpo) ou banco fora
//   413 corpo > 256 KB · 401 segredo/assinatura · 400 JSON ou formato
//   200 { ok, id, duplicado, situacao } para tudo o que foi registrado (inclusive repetido e ignorado)
// O processamento roda depois da resposta (after) ou antes dela com WEBHOOKS_SINCRONO=1.
// A rota (app/api/webhooks/abacatepay/route.ts) só injeta o Supabase e o after().

export const LIMITE_BYTES = 256 * 1024;

/** Segredo aceito no ensaio quando ABACATEPAY_WEBHOOK_SEGREDO não está no ambiente (nunca em modo real). */
export const SEGREDO_DE_ENSAIO = "segredo-de-ensaio-nao-use-em-producao";

export function segredoDoWebhook(env: Env = process.env): string | null {
  const segredo = variavel("ABACATEPAY_WEBHOOK_SEGREDO", env);
  if (segredo && segredo.length >= 16) return segredo;
  return modoDeEnsaio(env) ? SEGREDO_DE_ENSAIO : null;
}

export interface RegistroDoEvento {
  id: string;
  inserido: boolean;
  status: string;
}

export interface ResultadoDoProcessamento {
  situacao: "processado" | "ignorado" | "erro" | "duplicado";
  detalhe?: string;
}

export interface DepsDoWebhook {
  env?: Env;
  /** Grava o evento (RPC registrar_evento_abacatepay). Lançar → 503. */
  registrar(evento: EventoNormalizado, args: { json: unknown; hash: string; status: "recebido" | "ignorado"; motivo: string | null }): Promise<RegistroDoEvento>;
  /** Aplica o evento (RPC aplicar_evento_assinatura + notificações). */
  processar(idExterno: string): Promise<ResultadoDoProcessamento>;
  /** `after()` do Next; sem ele o processamento roda em segundo plano na própria promessa. */
  agendar?(tarefa: () => Promise<unknown>): void;
  log?: Pick<Console, "info" | "warn" | "error">;
}

function resposta(status: number, corpo: Record<string, unknown>): Response {
  return Response.json(corpo, { status });
}

export async function tratarWebhookAbacatePay(request: Request, deps: DepsDoWebhook): Promise<Response> {
  const env = deps.env ?? process.env;
  const log = deps.log ?? console;

  const segredo = segredoDoWebhook(env);
  if (!segredo) return resposta(503, { ok: false, erro: "webhook da AbacatePay não configurado neste ambiente (ABACATEPAY_WEBHOOK_SEGREDO)" });

  const declarado = Number(request.headers.get("content-length") ?? 0);
  if (declarado > LIMITE_BYTES) return resposta(413, { ok: false, erro: "corpo maior que 256 KB" });
  const corpo = await request.text();
  if (Buffer.byteLength(corpo, "utf8") > LIMITE_BYTES) return resposta(413, { ok: false, erro: "corpo maior que 256 KB" });

  const url = new URL(request.url);
  const recebido = request.headers.get("x-webhook-secret") ?? url.searchParams.get("webhookSecret");
  if (!segredoIgual(recebido, segredo)) {
    log.warn("[webhook abacatepay] 401: segredo não bate");
    return resposta(401, { ok: false, erro: "não autenticado" });
  }
  const chavePublica = variavel("ABACATEPAY_CHAVE_PUBLICA", env);
  if (chavePublica && !verificarAssinatura(corpo, request.headers.get("x-webhook-signature"), chavePublica)) {
    log.warn("[webhook abacatepay] 401: assinatura HMAC não bate");
    return resposta(401, { ok: false, erro: "assinatura inválida" });
  }

  let json: unknown;
  try {
    json = JSON.parse(corpo);
  } catch {
    return resposta(400, { ok: false, erro: "JSON inválido" });
  }
  const hash = hashDoCorpo(corpo);
  const normalizado = normalizar(json, { hashDoCorpo: hash });
  if (!normalizado.ok) {
    log.warn(`[webhook abacatepay] 400: ${normalizado.erro}`);
    return resposta(400, { ok: false, erro: normalizado.erro });
  }
  const evento = normalizado.evento;

  // O que não é assinatura fica registrado como ignorado (idempotência e auditoria valem igual).
  let statusInicial: "recebido" | "ignorado" = evento.tipo.startsWith("assinatura_") ? "recebido" : "ignorado";
  let motivo = statusInicial === "ignorado" ? evento.motivo ?? "evento fora do módulo Assinaturas" : null;
  const estado = estadoDaIntegracao(env);
  if (statusInicial === "recebido" && evento.devMode && estado.modo === "real" && estado.chave === "producao") {
    statusInicial = "ignorado";
    motivo = "evento de teste (devMode) numa conta de produção";
  }

  let registro: RegistroDoEvento;
  try {
    registro = await deps.registrar(evento, { json, hash, status: statusInicial, motivo });
  } catch (erro) {
    log.error(`[webhook abacatepay] 503 ao registrar ${evento.tipoBruto} ${evento.idExterno}: ${erro instanceof Error ? erro.message : String(erro)}`);
    return resposta(503, { ok: false, erro: "não foi possível registrar o evento; tente de novo" });
  }
  log.info(`[webhook abacatepay] ${evento.tipoBruto} → ${evento.tipo} id=${evento.idExterno} evento=${registro.id} novo=${registro.inserido} status=${registro.status}${evento.devMode ? " devMode" : ""}`);

  const base = { ok: true, id: registro.id, duplicado: !registro.inserido };
  if (registro.status === "ignorado") return resposta(200, { ...base, situacao: "ignorado", motivo });
  if (!registro.inserido && registro.status === "processado") return resposta(200, { ...base, situacao: "duplicado" });

  // Novo, ou repetido que ficou em recebido/erro: processa (de novo). A RPC é idempotente.
  if (env.WEBHOOKS_SINCRONO === "1") {
    const r = await deps.processar(evento.idExterno);
    return resposta(200, { ...base, situacao: r.situacao, detalhe: r.detalhe });
  }
  const tarefa = () => deps.processar(evento.idExterno).catch((erro) => log.error(`[webhook abacatepay] falha ao processar ${evento.idExterno}: ${erro instanceof Error ? erro.message : String(erro)}`));
  if (deps.agendar) deps.agendar(tarefa);
  else void tarefa();
  return resposta(200, { ...base, situacao: "recebido" });
}

// ----- implementação com o Supabase (chave secreta) --------------------------------------

type Admin = Pick<SupabaseClient, "rpc" | "from">;

export function registrarComSupabase(admin: Admin | (() => Admin)): DepsDoWebhook["registrar"] {
  return async (evento, { json, hash, status, motivo }) => {
    const cliente = typeof admin === "function" ? admin() : admin;
    // O corpo gravado é o evento original: aplicar_evento_assinatura lê data.subscription/checkout/payment dele
    const corpo = json && typeof json === "object" && !Array.isArray(json) ? (json as Record<string, unknown>) : { id: evento.idExterno, event: evento.tipoBruto };
    const { data, error } = await cliente.rpc("registrar_evento_abacatepay", {
      p_id_externo: evento.idExterno,
      p_tipo: evento.tipoBruto,
      p_corpo: motivo ? { ...corpo, _motivo: motivo } : corpo,
      p_hash: hash,
      p_dev_mode: evento.devMode,
      p_status: status,
    });
    if (error) throw new Error(error.message);
    const r = (data ?? {}) as { inserido?: boolean; id?: string; status?: string };
    return { id: String(r.id ?? ""), inserido: r.inserido === true, status: String(r.status ?? status) };
  };
}

export function processarComSupabase(admin: Admin | (() => Admin), log: Pick<Console, "info" | "warn" | "error"> = console): DepsDoWebhook["processar"] {
  return async (idExterno) => {
    const cliente = typeof admin === "function" ? admin() : admin;
    const { data, error } = await cliente.rpc("aplicar_evento_assinatura", { p_id_externo: idExterno });
    if (error) return { situacao: "erro", detalhe: error.message };
    const r = (data ?? {}) as { situacao?: string; detalhe?: string; tipo?: string; assinatura_id?: string; empresa_id?: string };
    const situacao = (["processado", "ignorado", "erro", "duplicado"].includes(r.situacao ?? "") ? r.situacao : "erro") as ResultadoDoProcessamento["situacao"];
    if (situacao === "processado" && r.empresa_id && r.tipo) {
      await notificarAdmins(cliente, { empresaId: r.empresa_id, tipo: r.tipo, assinaturaId: r.assinatura_id ?? null, idExterno }).catch((erro) =>
        log.warn(`[webhook abacatepay] notificação não gravada: ${erro instanceof Error ? erro.message : String(erro)}`),
      );
    }
    return { situacao, detalhe: r.detalhe };
  };
}

/** Avisa os admins da empresa no sino (tabela notificacao da 0001). Melhor esforço. */
async function notificarAdmins(admin: Admin, args: { empresaId: string; tipo: string; assinaturaId: string | null; idExterno: string }): Promise<void> {
  const { data: admins } = await admin.from("usuario").select("id").eq("empresa_id", args.empresaId).eq("papel", "admin").eq("ativo", true);
  if (!admins?.length) return;
  let cliente = "um assinante";
  let valor: string | null = null;
  if (args.assinaturaId) {
    const { data: a } = await admin.from("assinatura").select("cliente:cliente_id (nome), plano:plano_id (preco_centavos)").eq("id", args.assinaturaId).maybeSingle();
    const linha = (a ?? null) as { cliente?: { nome?: string } | null; plano?: { preco_centavos?: number } | null } | null;
    if (linha?.cliente?.nome) cliente = linha.cliente.nome;
    if (linha?.plano?.preco_centavos) valor = moeda(linha.plano.preco_centavos);
  }
  const titulos: Record<string, string> = {
    "subscription.completed": `Pagamento recebido de ${cliente}${valor ? ` (${valor})` : ""}`,
    "subscription.renewed": `Assinatura de ${cliente} renovada${valor ? ` (${valor})` : ""}`,
    "subscription.trial_started": `${cliente} começou o período de teste`,
    "subscription.payment_failed": `Pagamento de ${cliente} falhou: assinatura em atraso`,
    "subscription.cancelled": `Assinatura de ${cliente} cancelada`,
  };
  const titulo = titulos[args.tipo];
  if (!titulo) return;
  const linhas = (admins as { id: string }[]).map((u) => ({
    empresa_id: args.empresaId,
    usuario_id: u.id,
    tipo: "assinatura",
    titulo: titulo.slice(0, 140),
    corpo: `Evento ${args.tipo} (${args.idExterno}) aplicado pelo webhook da AbacatePay.`,
    link: "/assinaturas",
  }));
  const { error } = await admin.from("notificacao").insert(linhas);
  if (error) throw new Error(error.message);
}
