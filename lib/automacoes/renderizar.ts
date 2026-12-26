// Automações: as {{variáveis}} dos textos e o valor de cada uma para um lead.
// Chave com ponto ({{lead.nome}}) para a pessoa entender de onde vem o dado.
// Roda nos dois lados: o motor monta o texto; o editor mostra "Como fica".

import type { Lead, ResumoDoEvento, TipoDeGatilho } from "./tipos";

export const FUSO_PADRAO = "America/Sao_Paulo";

export interface VariavelDaAutomacao {
  chave: string;
  rotulo: string;
  exemplo: string;
  grupo: string;
  /** Ausente = existe em todos os gatilhos. */
  gatilhos?: TipoDeGatilho[];
}

export const VARIAVEIS_DA_AUTOMACAO: VariavelDaAutomacao[] = [
  { chave: "lead.nome", rotulo: "Nome do lead", exemplo: "Maria Souza", grupo: "Lead" },
  { chave: "lead.primeiro_nome", rotulo: "Primeiro nome", exemplo: "Maria", grupo: "Lead" },
  { chave: "lead.telefone", rotulo: "Telefone", exemplo: "(34) 99999-9999", grupo: "Lead" },
  { chave: "lead.email", rotulo: "E-mail", exemplo: "maria@exemplo.com", grupo: "Lead" },
  { chave: "lead.origem", rotulo: "Origem", exemplo: "Site", grupo: "Lead" },
  { chave: "lead.valor_estimado", rotulo: "Valor estimado", exemplo: "R$ 5.000,00", grupo: "Lead" },
  { chave: "lead.link", rotulo: "Link do lead", exemplo: "https://seu-sistema.vercel.app/crm/leads/…", grupo: "Lead" },
  { chave: "lead.criado_em", rotulo: "Quando chegou", exemplo: "27/10/2026 14:32", grupo: "Lead" },
  { chave: "etapa.nome", rotulo: "Coluna atual", exemplo: "Proposta", grupo: "Lead" },
  { chave: "funil.nome", rotulo: "Funil", exemplo: "Comercial", grupo: "Lead" },
  { chave: "responsavel.nome", rotulo: "Responsável", exemplo: "Ana Lima", grupo: "Responsável" },
  { chave: "responsavel.primeiro_nome", rotulo: "Primeiro nome do responsável", exemplo: "Ana", grupo: "Responsável" },
  { chave: "responsavel.email", rotulo: "E-mail do responsável", exemplo: "ana@exemplo.com", grupo: "Responsável" },
  { chave: "gatilho.de_etapa", rotulo: "Coluna de onde saiu", exemplo: "Contato", grupo: "O que aconteceu", gatilhos: ["lead_mudou_coluna"] },
  { chave: "gatilho.para_etapa", rotulo: "Coluna para onde foi", exemplo: "Proposta", grupo: "O que aconteceu", gatilhos: ["lead_mudou_coluna"] },
  { chave: "gatilho.tempo_parado", rotulo: "Tempo parado", exemplo: "3 dias", grupo: "O que aconteceu", gatilhos: ["parado_na_coluna"] },
  { chave: "gatilho.responsavel_anterior", rotulo: "Responsável anterior", exemplo: "Carlos Dias", grupo: "O que aconteceu", gatilhos: ["responsavel_mudou"] },
  { chave: "agendamento.data", rotulo: "Data do compromisso", exemplo: "29/10/2026", grupo: "Compromisso", gatilhos: ["agendamento"] },
  { chave: "agendamento.hora", rotulo: "Hora do compromisso", exemplo: "14:30", grupo: "Compromisso", gatilhos: ["agendamento"] },
  { chave: "agendamento.titulo", rotulo: "Título do compromisso", exemplo: "Avaliação", grupo: "Compromisso", gatilhos: ["agendamento"] },
  { chave: "automacao.nome", rotulo: "Nome da automação", exemplo: "Proposta sem resposta", grupo: "Automação" },
  { chave: "empresa.nome", rotulo: "Nome da empresa", exemplo: "Clínica Sorriso", grupo: "Automação" },
  { chave: "hoje", rotulo: "Data de hoje", exemplo: "27/10/2026", grupo: "Automação" },
  { chave: "agora", rotulo: "Hora agora", exemplo: "14:32", grupo: "Automação" },
];

export function variaveisDoGatilho(tipo: TipoDeGatilho | null | undefined): VariavelDaAutomacao[] {
  if (!tipo) return VARIAVEIS_DA_AUTOMACAO;
  return VARIAVEIS_DA_AUTOMACAO.filter((v) => !v.gatilhos || v.gatilhos.includes(tipo));
}

/** {{x}} do texto que não é variável deste gatilho (sairia como está escrita). */
export function variaveisDesconhecidas(texto: string | null | undefined, tipo: TipoDeGatilho | null | undefined): string[] {
  const validas = new Set(variaveisDoGatilho(tipo).map((v) => v.chave));
  const achadas = new Set<string>();
  for (const m of String(texto ?? "").matchAll(/{{\s*([^{}]*?)\s*}}/g)) {
    const chave = m[1] ?? "";
    if (!validas.has(chave)) achadas.add(chave);
  }
  return [...achadas];
}

const VAZIA = "\u0000";

/** Tira a marca de variável vazia sem deixar espaço, vírgula ou parêntese sobrando. */
export function limparVazias(texto: string): string {
  return texto
    .replace(/\(\s*\u0000\s*\)/g, "")
    .replace(/[,;:]\s*\u0000/g, "")
    .replace(/\u0000\s*[,;:]/g, "")
    .replace(/\u0000/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +([.,;:!?])/g, "$1")
    .replace(/^[ \t]+|[ \t]+$/gm, "")
    .trim();
}

/**
 * Troca as {{variáveis}} pelos valores de `vars` ({ "lead.nome": … }).
 * Conhecida e vazia some sem deixar sobra; a que não está em `vars` fica escrita.
 */
export function renderizar(texto: string | null | undefined, vars: Record<string, string | null | undefined> = {}): string {
  if (!texto) return "";
  let teveVazia = false;
  const saida = String(texto).replace(/{{\s*([a-z_]+(?:\.[a-z_]+)*)\s*}}/g, (inteira, chave: string) => {
    if (!Object.prototype.hasOwnProperty.call(vars, chave)) return inteira;
    const v = vars[chave];
    if (v === undefined || v === null || String(v) === "") {
      teveVazia = true;
      return VAZIA;
    }
    return String(v);
  });
  return teveVazia ? limparVazias(saida) : saida;
}

/** Os exemplos do catálogo, para a prévia "Como fica" sem um lead de verdade. */
export function exemplosDasVariaveis(tipo: TipoDeGatilho | null | undefined): Record<string, string> {
  return Object.fromEntries(variaveisDoGatilho(tipo).map((v) => [v.chave, v.exemplo]));
}

// ─── formatos (pt-BR, fuso de São Paulo) ─────────────────────────────────────

const valida = (iso: string | null | undefined): Date | null => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
};

export function partesNoFuso(d: Date, fuso = FUSO_PADRAO): { ano: number; mes: number; dia: number; hora: number; minuto: number } {
  const partes = new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d);
  const n = (t: string) => Number(partes.find((p) => p.type === t)?.value ?? 0);
  return { ano: n("year"), mes: n("month"), dia: n("day"), hora: n("hour") % 24, minuto: n("minute") };
}

const dd = (n: number) => String(n).padStart(2, "0");

export function dataSp(iso: string | null | undefined, fuso = FUSO_PADRAO): string {
  const d = valida(iso);
  if (!d) return "";
  const p = partesNoFuso(d, fuso);
  return `${dd(p.dia)}/${dd(p.mes)}/${p.ano}`;
}

export function horaSp(iso: string | null | undefined, fuso = FUSO_PADRAO): string {
  const d = valida(iso);
  if (!d) return "";
  const p = partesNoFuso(d, fuso);
  return `${dd(p.hora)}:${dd(p.minuto)}`;
}

/** "27/10 às 14:32" (curto, para o histórico e o teste). */
export function diaEHoraSp(iso: string | null | undefined, fuso = FUSO_PADRAO): string {
  const d = valida(iso);
  if (!d) return "";
  const p = partesNoFuso(d, fuso);
  return `${dd(p.dia)}/${dd(p.mes)} às ${dd(p.hora)}:${dd(p.minuto)}`;
}

/** 123456 centavos → "R$ 1.234,56". */
export function emReais(centavos: number | null | undefined): string {
  if (centavos === null || centavos === undefined || !Number.isFinite(Number(centavos))) return "";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(centavos) / 100).replace(/\s/g, " ");
}

/** "(34) 99999-9999" a partir de 5534999999999 ou 34999999999; outro formato volta como veio. */
export function telefoneBonito(telefone: string | null | undefined): string {
  const d = String(telefone ?? "").replace(/\D/g, "");
  if (!d) return "";
  const n = d.startsWith("55") && d.length >= 12 ? d.slice(2) : d;
  if (n.length === 11) return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
  if (n.length === 10) return `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
  return String(telefone);
}

/** "3 dias", "5 horas", "40 minutos" desde `desde`. */
export function tempoDesde(desde: string | null | undefined, agora: Date = new Date()): string {
  const d = valida(desde);
  if (!d) return "";
  const min = Math.max(0, Math.floor((agora.getTime() - d.getTime()) / 60_000));
  if (min < 60) return `${min} ${min === 1 ? "minuto" : "minutos"}`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} ${h === 1 ? "hora" : "horas"}`;
  const dias = Math.floor(h / 24);
  return `${dias} ${dias === 1 ? "dia" : "dias"}`;
}

const primeiroNome = (nome: string | null | undefined): string => String(nome ?? "").trim().split(/\s+/)[0] ?? "";

export interface FontesDasVariaveis {
  lead: Lead;
  etapa?: { nome: string } | null;
  funil?: { nome: string } | null;
  responsavel?: { nome: string; email?: string | null } | null;
  evento?: ResumoDoEvento | null;
  /** Nome do responsável anterior (gatilho responsavel_mudou), já lido. */
  responsavelAnterior?: { nome: string } | null;
  automacao?: { nome: string } | null;
  empresa?: { nome: string } | null;
  siteUrl?: string | null;
  agora?: Date;
  fuso?: string;
}

/** O mapa plano das variáveis para um lead e um evento. O que não se aplica vira "". */
export function montarVariaveis(f: FontesDasVariaveis): Record<string, string> {
  const agora = f.agora ?? new Date();
  const fuso = f.fuso ?? FUSO_PADRAO;
  const d = (f.evento?.dados ?? {}) as Record<string, unknown>;
  const etapaDoEvento = (d.etapa && typeof d.etapa === "object" ? d.etapa : {}) as Record<string, unknown>;
  const resp = (d.responsavel && typeof d.responsavel === "object" ? d.responsavel : {}) as Record<string, unknown>;
  const str = (x: unknown) => (typeof x === "string" ? x : "");
  const lead = f.lead;
  const linkBase = (f.siteUrl ?? "").replace(/\/$/, "");
  return {
    "lead.nome": lead.nome ?? "",
    "lead.primeiro_nome": primeiroNome(lead.nome),
    "lead.telefone": telefoneBonito(lead.telefone),
    "lead.email": lead.email ?? "",
    "lead.origem": lead.origem ?? "",
    "lead.valor_estimado": emReais(lead.valor_estimado_centavos),
    "lead.link": linkBase ? `${linkBase}/crm/leads/${lead.id}` : `/crm/leads/${lead.id}`,
    "lead.criado_em": lead.criado_em ? `${dataSp(lead.criado_em, fuso)} ${horaSp(lead.criado_em, fuso)}` : "",
    "etapa.nome": f.etapa?.nome ?? "",
    "funil.nome": f.funil?.nome ?? "",
    "responsavel.nome": f.responsavel?.nome ?? "",
    "responsavel.primeiro_nome": primeiroNome(f.responsavel?.nome),
    "responsavel.email": f.responsavel?.email ?? "",
    "gatilho.de_etapa": str(etapaDoEvento.de_nome),
    "gatilho.para_etapa": str(etapaDoEvento.para_nome),
    "gatilho.tempo_parado": f.evento?.tipo === "parado_na_coluna" ? tempoDesde(str(d.etapa_desde), agora) : "",
    "gatilho.responsavel_anterior": resp.de ? (f.responsavelAnterior?.nome ?? "") : "",
    "agendamento.data": f.evento?.tipo === "agendamento" ? dataSp(str(d.inicio_em), fuso) : "",
    "agendamento.hora": f.evento?.tipo === "agendamento" ? horaSp(str(d.inicio_em), fuso) : "",
    "agendamento.titulo": f.evento?.tipo === "agendamento" ? str(d.titulo) : "",
    "automacao.nome": f.automacao?.nome ?? "",
    "empresa.nome": f.empresa?.nome ?? "",
    hoje: dataSp(agora.toISOString(), fuso),
    agora: horaSp(agora.toISOString(), fuso),
  };
}

/** Avisos da prévia: variáveis desconhecidas e as que ficariam vazias para este lead. */
export function alertasDeVariaveis(texto: string | null | undefined, vars: Record<string, string>, tipo: TipoDeGatilho | null | undefined): string[] {
  const alertas: string[] = [];
  const desconhecidas = variaveisDesconhecidas(texto, tipo);
  if (desconhecidas.length) alertas.push(`Variável desconhecida: ${desconhecidas.map((v) => `{{${v}}}`).join(", ")} (sai como está escrita).`);
  const vazias: string[] = [];
  for (const m of String(texto ?? "").matchAll(/{{\s*([a-z_]+(?:\.[a-z_]+)*)\s*}}/g)) {
    const chave = m[1] ?? "";
    if (Object.prototype.hasOwnProperty.call(vars, chave) && !vars[chave]) vazias.push(chave);
  }
  if (vazias.length) alertas.push(`Sem valor para este lead: ${[...new Set(vazias)].map((v) => `{{${v}}}`).join(", ")}.`);
  return alertas;
}
