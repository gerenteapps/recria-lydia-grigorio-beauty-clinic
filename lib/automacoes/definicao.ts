// Automações: a definição "quando → se → então" — esquema zod, normalização,
// validação, limites, rótulos e o catálogo de falhas. Roda nos dois lados
// (o editor valida ao vivo; o servidor valida antes de salvar).

import { z } from "zod";
import type { Definicao, Gatilho, Passo, Problema, TipoDeGatilho, TipoDePasso, UnidadeDeTempo } from "./tipos";

export const VERSAO_DA_DEFINICAO = 1 as const;

export const TIPOS_DE_GATILHO: TipoDeGatilho[] = ["lead_criado", "lead_mudou_coluna", "responsavel_mudou", "agendamento", "parado_na_coluna"];
export const TIPOS_DE_PASSO: TipoDePasso[] = ["esperar", "criar_tarefa", "avisar_no_sino", "enviar_whatsapp", "mover_lead", "trocar_responsavel", "webhook"];
export const PASSOS_EXTERNOS: TipoDePasso[] = ["webhook", "enviar_whatsapp"];

export const UNIDADES_DE_TEMPO: Record<UnidadeDeTempo, number> = { minutos: 1, horas: 60, dias: 1440 };

export const LIMITES = {
  nomeMin: 3,
  nomeMax: 120,
  descricaoMax: 1000,
  passos: 20,
  esperas: 10,
  /** Espera: de 1 minuto a 90 dias. */
  esperaMinMinutos: 1,
  esperaMaxMinutos: 90 * 1440,
  /** "Parado há": de 1 hora a 365 dias. */
  paradoMinMinutos: 60,
  paradoMaxMinutos: 365 * 1440,
  prazoMaxMinutos: 365 * 1440,
  titulo: 200,
  texto: 4096,
  textoDoSino: 1000,
  destinatarios: 20,
  url: 2000,
  camposDoWebhook: 30,
  itensDasCondicoes: 20,
  idsPorLista: 50,
  intervaloMinimoPadrao: 5,
  intervaloMinimoMax: 1440,
  limitePorHoraPadrao: 100,
  limitePorHoraMax: 1000,
  /** O JSON inteiro da definição (o banco confere o mesmo). */
  definicaoBytes: 128 * 1024,
};

export const ROTULO_DO_GATILHO: Record<TipoDeGatilho, string> = {
  lead_criado: "Lead novo chegou",
  lead_mudou_coluna: "Lead mudou de coluna",
  responsavel_mudou: "Responsável mudou",
  agendamento: "Compromisso na agenda",
  parado_na_coluna: "Lead parado na coluna",
};

export const ROTULO_DO_PASSO: Record<TipoDePasso, string> = {
  esperar: "Esperar",
  criar_tarefa: "Criar tarefa",
  avisar_no_sino: "Avisar no sino",
  enviar_whatsapp: "Mandar WhatsApp ao lead",
  mover_lead: "Mover o lead",
  trocar_responsavel: "Trocar o responsável",
  webhook: "Mandar para outro sistema",
};

export const ROTULO_DO_EVENTO_DE_AGENDAMENTO = {
  marcado: "marcado",
  realizado: "realizado",
  faltou: "o lead faltou",
  cancelado: "cancelado",
} as const;

/** O texto que a pessoa vê para cada falha de passo; o detalhe técnico fica em erro_detalhe. */
export const FALHAS: Record<string, { mensagem: string }> = {
  PESSOA_INATIVA: { mensagem: "A pessoa escolhida não está mais ativa no sistema." },
  SEM_RESPONSAVEL: { mensagem: "O lead estava sem responsável." },
  COLUNA_NAO_EXISTE: { mensagem: "A coluna escolhida não existe mais." },
  FUNIL_NAO_EXISTE: { mensagem: "O funil escolhido não existe mais." },
  MUDOU_NO_MEIO: { mensagem: "O lead mudou enquanto a automação agia; o passo não foi aplicado." },
  WEBHOOK_URL_RECUSADA: { mensagem: "O endereço do outro sistema foi recusado (só https, fora da rede interna)." },
  WEBHOOK_ERRO_HTTP: { mensagem: "O outro sistema respondeu com erro." },
  WEBHOOK_TEMPO_ESGOTADO: { mensagem: "O outro sistema não respondeu em 10 segundos." },
  ATRASADO: { mensagem: "Passou da hora: o passo ficou para trás e não foi feito." },
  LEAD_SEM_TELEFONE: { mensagem: "O lead não tem telefone: o WhatsApp não foi mandado." },
  LEAD_NAO_QUER_MENSAGENS: { mensagem: "O lead pediu para não receber mensagens automáticas." },
  SEM_TEXTO: { mensagem: "A mensagem ficou vazia depois de trocar as variáveis." },
  SEM_WHATSAPP: { mensagem: "O WhatsApp do sistema não está configurado ou conectado (Configurações › WhatsApp)." },
  LIMITE_DO_WHATSAPP: { mensagem: "O limite de mensagens automáticas do número foi atingido (30 por hora ou 200 por dia)." },
  WHATSAPP_FALHOU: { mensagem: "A UAZAPI não mandou a mensagem." },
  ERRO_INTERNO: { mensagem: "Algo deu errado do nosso lado. O detalhe técnico fica no histórico." },
};

export function mensagemDaFalha(codigo: string | null | undefined): string {
  return ((codigo && FALHAS[codigo]) || FALHAS.ERRO_INTERNO!).mensagem;
}

// ─── esquema zod (zod 4) ──────────────────────────────────────────────────────

const id = z.string().min(1).max(64);
const listaDeIds = z.array(id).max(LIMITES.idsPorLista);
const unidade = z.enum(["minutos", "horas", "dias"]);
const seFalhar = z.enum(["parar", "continuar"]).default("parar");
const tempo = z.object({ quantidade: z.number().int().min(0).max(LIMITES.prazoMaxMinutos), unidade });

export const AlvoDeEtapaSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("qualquer") }),
  z.object({ tipo: z.literal("etapas"), ids: listaDeIds }),
  z.object({ tipo: z.literal("nome"), nome: z.string().trim().min(1).max(120) }),
]);

export const GatilhoSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("lead_criado"), funis: listaDeIds.default([]), origens: z.array(z.string().trim().min(1).max(80)).max(LIMITES.idsPorLista).default([]) }),
  z.object({ tipo: z.literal("lead_mudou_coluna"), funil_id: id.nullable().default(null), de: AlvoDeEtapaSchema.default({ tipo: "qualquer" }), para: AlvoDeEtapaSchema.default({ tipo: "qualquer" }) }),
  z.object({ tipo: z.literal("responsavel_mudou"), para_usuarios: listaDeIds.default([]) }),
  z.object({ tipo: z.literal("agendamento"), eventos: z.array(z.enum(["marcado", "realizado", "faltou", "cancelado"])).max(4).default([]) }),
  z.object({
    tipo: z.literal("parado_na_coluna"),
    funil_id: id.nullable().default(null),
    etapas: listaDeIds.default([]),
    quantidade: z.number().int().min(1).max(365 * 24),
    unidade: z.enum(["horas", "dias"]),
  }),
]);

export const CondicaoSchema = z.object({
  campo: z.enum(["origem", "valor_estimado_centavos", "etiquetas", "responsavel_id", "funil_id", "status"]),
  op: z.enum(["igual", "diferente", "contem", "maior", "menor", "vazio", "preenchido"]),
  valor: z.union([z.string().max(200), z.number()]).optional(),
});

export const DestinatarioSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("responsavel_do_lead") }),
  z.object({ tipo: z.literal("dono") }),
  z.object({ tipo: z.literal("usuario"), id }),
]);

export const PassoSchema = z.discriminatedUnion("tipo", [
  z.object({
    id,
    tipo: z.literal("esperar"),
    quantidade: z.number().int().min(1).max(LIMITES.esperaMaxMinutos),
    unidade,
    guarda: z.enum(["nenhuma", "ainda_na_coluna"]).default("nenhuma"),
  }),
  z.object({
    id,
    tipo: z.literal("criar_tarefa"),
    titulo: z.string().max(LIMITES.titulo).default(""),
    descricao: z.string().max(LIMITES.texto).default(""),
    para: DestinatarioSchema.default({ tipo: "responsavel_do_lead" }),
    prazo: tempo.default({ quantidade: 1, unidade: "dias" }),
    se_falhar: seFalhar,
  }),
  z.object({
    id,
    tipo: z.literal("avisar_no_sino"),
    para: z.array(DestinatarioSchema).max(LIMITES.destinatarios).default([{ tipo: "responsavel_do_lead" }]),
    titulo: z.string().max(LIMITES.titulo).default(""),
    texto: z.string().max(LIMITES.textoDoSino).default(""),
    se_falhar: seFalhar,
  }),
  z.object({ id, tipo: z.literal("enviar_whatsapp"), texto: z.string().max(4000).default(""), se_falhar: seFalhar }),
  z.object({ id, tipo: z.literal("mover_lead"), funil_id: id.nullable().default(null), etapa_id: z.string().max(64).default(""), se_falhar: seFalhar }),
  z.object({
    id,
    tipo: z.literal("trocar_responsavel"),
    para: z.union([DestinatarioSchema, z.object({ tipo: z.literal("ninguem") })]).default({ tipo: "dono" }),
    se_falhar: seFalhar,
  }),
  z.object({
    id,
    tipo: z.literal("webhook"),
    url: z.string().trim().max(LIMITES.url).default(""),
    campos: z.array(z.string().trim().min(1).max(60)).max(LIMITES.camposDoWebhook).default([]),
    tentar_de_novo: z.boolean().default(false),
    se_falhar: seFalhar,
  }),
]);

export const DefinicaoSchema = z.object({
  v: z.literal(1).default(1),
  gatilho: GatilhoSchema.nullable().default(null),
  condicoes: z.object({ op: z.enum(["and", "or"]).default("and"), items: z.array(CondicaoSchema).max(LIMITES.itensDasCondicoes).default([]) }).default({ op: "and", items: [] }),
  passos: z.array(PassoSchema).max(LIMITES.passos).default([]),
  opcoes: z
    .object({
      intervalo_minimo_min: z.number().int().min(0).max(LIMITES.intervaloMinimoMax).default(LIMITES.intervaloMinimoPadrao),
      limite_por_hora: z.number().int().min(1).max(LIMITES.limitePorHoraMax).default(LIMITES.limitePorHoraPadrao),
      se_ja_estiver: z.enum(["ignorar", "recomecar"]).default("ignorar"),
    })
    .default({ intervalo_minimo_min: LIMITES.intervaloMinimoPadrao, limite_por_hora: LIMITES.limitePorHoraPadrao, se_ja_estiver: "ignorar" }),
});

export type DefinicaoValidada = z.infer<typeof DefinicaoSchema>;

/** Uma definição vazia (o editor começa daqui). */
export function definicaoVazia(): Definicao {
  return {
    v: 1,
    gatilho: null,
    condicoes: { op: "and", items: [] },
    passos: [],
    opcoes: { intervalo_minimo_min: LIMITES.intervaloMinimoPadrao, limite_por_hora: LIMITES.limitePorHoraPadrao, se_ja_estiver: "ignorar" },
  };
}

export function novoId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

/**
 * Entrada qualquer (JSON do banco, formulário) → definição no formato previsível.
 * Nunca lança: passos e gatilho que não batem com o esquema somem; quem diz se
 * está certa é validarDefinicao.
 */
export function normalizarDefinicao(entrada: unknown): Definicao {
  const r = DefinicaoSchema.safeParse(entrada);
  if (r.success) return r.data as Definicao;
  if (!entrada || typeof entrada !== "object") return definicaoVazia();
  const e = entrada as Record<string, unknown>;
  const gatilho = GatilhoSchema.nullable().safeParse(e.gatilho ?? null);
  const passos = Array.isArray(e.passos) ? e.passos.map((p) => PassoSchema.safeParse(p)).filter((p) => p.success).map((p) => p.data as Passo) : [];
  const base = DefinicaoSchema.safeParse({ ...e, gatilho: gatilho.success ? gatilho.data : null, passos, condicoes: undefined, opcoes: undefined });
  const def = base.success ? (base.data as Definicao) : definicaoVazia();
  const condicoes = DefinicaoSchema.shape.condicoes.safeParse(e.condicoes);
  if (condicoes.success) def.condicoes = condicoes.data;
  const opcoes = DefinicaoSchema.shape.opcoes.safeParse(e.opcoes);
  if (opcoes.success) def.opcoes = opcoes.data;
  return def;
}

export function emMinutos(quantidade: number | null | undefined, unidade: string | null | undefined): number {
  const n = Number(quantidade);
  const fator = UNIDADES_DE_TEMPO[(unidade ?? "") as UnidadeDeTempo];
  if (!Number.isFinite(n) || !fator) return NaN;
  return n * fator;
}

export function temCondicoes(def: Definicao): boolean {
  return def.condicoes.items.length > 0;
}

export function temPassoExterno(def: Definicao): boolean {
  return def.passos.some((p) => PASSOS_EXTERNOS.includes(p.tipo));
}

/** Só a parte sem rede da URL do webhook (o servidor confere DNS/SSRF em webhook/url-segura.ts). */
export function problemasDaUrl(url: string): string[] {
  const t = String(url ?? "").trim();
  if (!t) return ["Digite o endereço (https://…)."];
  let u: URL;
  try {
    u = new URL(t);
  } catch {
    return ["Endereço inválido."];
  }
  const problemas: string[] = [];
  if (u.protocol !== "https:") problemas.push("Só endereços https.");
  if (u.username || u.password) problemas.push("Endereço com usuário e senha não é aceito.");
  const host = u.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") || /^(\d+\.){3}\d+$/.test(host) || host.startsWith("[")) {
    problemas.push("Use um nome de domínio público, não IP nem rede interna.");
  }
  return problemas;
}

export function hostDaUrl(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}

const erro = (caminho: string, mensagem: string): Problema => ({ caminho, mensagem, nivel: "erro" });
const aviso = (caminho: string, mensagem: string): Problema => ({ caminho, mensagem, nivel: "aviso" });

function problemasDoGatilho(g: Gatilho | null, nivel: "completa" | "rascunho"): Problema[] {
  const ps: Problema[] = [];
  if (!g) {
    if (nivel === "completa") ps.push(erro("gatilho", "Escolha o que dispara a automação."));
    return ps;
  }
  switch (g.tipo) {
    case "lead_mudou_coluna":
      if (g.de.tipo === "etapas" && g.de.ids.length === 0) ps.push(erro("gatilho.de", "Escolha a coluna de onde o lead sai."));
      if (g.para.tipo === "etapas" && g.para.ids.length === 0) ps.push(erro("gatilho.para", "Escolha a coluna para onde o lead vai."));
      if (g.de.tipo === "qualquer" && g.para.tipo === "qualquer") ps.push(aviso("gatilho", "Vai disparar em toda mudança de coluna."));
      break;
    case "agendamento":
      if (g.eventos.length === 0) ps.push(erro("gatilho.eventos", "Escolha pelo menos uma mudança do compromisso."));
      break;
    case "parado_na_coluna": {
      if (g.etapas.length === 0) ps.push(erro("gatilho.etapas", "Escolha pelo menos uma coluna."));
      const min = emMinutos(g.quantidade, g.unidade);
      if (!Number.isFinite(min) || min < LIMITES.paradoMinMinutos) ps.push(erro("gatilho.quantidade", "O tempo parado precisa ser de pelo menos 1 hora."));
      if (min > LIMITES.paradoMaxMinutos) ps.push(erro("gatilho.quantidade", "O tempo parado vai até 365 dias."));
      break;
    }
    default:
      break;
  }
  return ps;
}

function problemasDoPasso(p: Passo, i: number): Problema[] {
  const ps: Problema[] = [];
  const c = (campo: string) => `passos.${i}.${campo}`;
  switch (p.tipo) {
    case "esperar": {
      const min = emMinutos(p.quantidade, p.unidade);
      if (!Number.isFinite(min) || min < LIMITES.esperaMinMinutos) ps.push(erro(c("quantidade"), "A espera precisa ser de pelo menos 1 minuto."));
      if (min > LIMITES.esperaMaxMinutos) ps.push(erro(c("quantidade"), "A espera vai até 90 dias."));
      break;
    }
    case "criar_tarefa":
      if (!p.titulo.trim()) ps.push(erro(c("titulo"), "Dê um título à tarefa."));
      break;
    case "avisar_no_sino":
      if (!p.titulo.trim()) ps.push(erro(c("titulo"), "Escreva o título do aviso."));
      if (p.para.length === 0) ps.push(erro(c("para"), "Escolha quem recebe o aviso."));
      break;
    case "enviar_whatsapp":
      if (!p.texto.trim()) ps.push(erro(c("texto"), "Escreva a mensagem."));
      break;
    case "mover_lead":
      if (!p.etapa_id) ps.push(erro(c("etapa_id"), "Escolha a coluna de destino."));
      break;
    case "trocar_responsavel":
      if (p.para.tipo === "usuario" && !p.para.id) ps.push(erro(c("para"), "Escolha a pessoa."));
      break;
    case "webhook":
      for (const m of problemasDaUrl(p.url)) ps.push(erro(c("url"), m));
      if (p.campos.length === 0) ps.push(aviso(c("campos"), "Nenhum dado marcado: só o id do lead vai no envio."));
      break;
    default:
      break;
  }
  return ps;
}

/**
 * Problemas da definição. `completa` (ativar) exige gatilho e pelo menos um passo
 * que faça algo; `rascunho` só aponta o que está quebrado no que foi preenchido.
 */
export function validarDefinicao(def: Definicao, { nivel = "completa" }: { nivel?: "completa" | "rascunho" } = {}): Problema[] {
  const ps: Problema[] = [...problemasDoGatilho(def.gatilho, nivel)];
  if (nivel === "completa" && def.passos.filter((p) => p.tipo !== "esperar").length === 0) {
    ps.push(erro("passos", "Adicione pelo menos uma ação (tarefa, aviso, mover, trocar responsável ou webhook)."));
  }
  if (def.passos.length > LIMITES.passos) ps.push(erro("passos", `No máximo ${LIMITES.passos} passos.`));
  if (def.passos.filter((p) => p.tipo === "esperar").length > LIMITES.esperas) ps.push(erro("passos", `No máximo ${LIMITES.esperas} esperas.`));
  const ultimo = def.passos[def.passos.length - 1];
  if (ultimo?.tipo === "esperar") ps.push(aviso(`passos.${def.passos.length - 1}`, "A automação termina numa espera: nada acontece depois dela."));
  def.passos.forEach((p, i) => ps.push(...problemasDoPasso(p, i)));
  if (def.passos.some((p) => p.tipo === "esperar" && p.guarda === "ainda_na_coluna") && def.gatilho && !["lead_mudou_coluna", "parado_na_coluna"].includes(def.gatilho.tipo)) {
    ps.push(aviso("passos", "\"Só se ainda estiver na coluna\" compara com a coluna em que o lead estava quando a automação começou."));
  }
  if (Buffer_byteLength(JSON.stringify(def)) > LIMITES.definicaoBytes) ps.push(erro("definicao", "A automação ficou grande demais (128 KB)."));
  return ps;
}

/** Tamanho em bytes sem depender do Buffer do Node (a tela também valida). */
function Buffer_byteLength(texto: string): number {
  return new TextEncoder().encode(texto).length;
}

export function errosDe(problemas: Problema[]): Problema[] {
  return problemas.filter((p) => p.nivel === "erro");
}

export function problemasDoNome(nome: string, descricao?: string | null): Problema[] {
  const ps: Problema[] = [];
  const n = String(nome ?? "").trim();
  if (n.length < LIMITES.nomeMin) ps.push(erro("nome", `Dê um nome com pelo menos ${LIMITES.nomeMin} letras.`));
  if (n.length > LIMITES.nomeMax) ps.push(erro("nome", `O nome vai até ${LIMITES.nomeMax} letras.`));
  if (descricao && descricao.length > LIMITES.descricaoMax) ps.push(erro("descricao", `A descrição vai até ${LIMITES.descricaoMax} letras.`));
  return ps;
}
