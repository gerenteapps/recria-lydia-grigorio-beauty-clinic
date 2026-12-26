// Peças puras do card do lead (0012, no padrão do Venttur): as respostas rápidas padrão e a limpeza da
// lista, o rótulo do dia na conversa (Hoje, Ontem, dd/mm/aaaa) e quem mandou cada mensagem de saída.

export const RESPOSTAS_PADRAO: readonly string[] = ["Olá!", "Sim", "Não", "Obrigado(a)", "Vou verificar"];
export const MAXIMO_DE_RESPOSTAS = 12;
export const LETRAS_DA_RESPOSTA = 40;

/** As respostas rápidas limpas: até 12, de 1 a 40 letras, sem repetir (sem ligar para maiúsculas). */
export function normalizarRespostas(textos: readonly string[]): string[] {
  const vistas = new Set<string>();
  const saida: string[] = [];
  for (const t of textos) {
    const limpo = String(t ?? "").replace(/\s+/g, " ").trim().slice(0, LETRAS_DA_RESPOSTA).trim();
    if (!limpo || vistas.has(limpo.toLowerCase())) continue;
    vistas.add(limpo.toLowerCase());
    saida.push(limpo);
    if (saida.length === MAXIMO_DE_RESPOSTAS) break;
  }
  return saida;
}

/** As respostas que a caixa mostra: as gravadas, ou as padrão quando não há nenhuma. */
export function respostasDaCaixa(gravadas: readonly string[]): string[] {
  const limpas = normalizarRespostas(gravadas);
  return limpas.length > 0 ? limpas : [...RESPOSTAS_PADRAO];
}

const FUSO = "America/Sao_Paulo";
const diaDoFuso = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const dataCurta = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit", year: "numeric" });

/** O dia de uma mensagem como chave (aaaa-mm-dd, no fuso de Brasília), para agrupar a conversa. */
export function chaveDoDia(iso: string): string {
  return diaDoFuso(new Date(iso));
}

/** A pílula do dia: "Hoje", "Ontem" ou dd/mm/aaaa (no fuso de Brasília). */
export function rotuloDoDia(iso: string, agora: Date = new Date()): string {
  const dia = diaDoFuso(new Date(iso));
  if (dia === diaDoFuso(agora)) return "Hoje";
  if (dia === diaDoFuso(new Date(agora.getTime() - 24 * 3_600_000))) return "Ontem";
  return dataCurta.format(new Date(iso));
}

export type QuemMandou = { tipo: "celular" | "ia" | "automacao" | "pessoa" | "sistema" | "lead"; rotulo: string | null };

/**
 * Quem mandou (como o Venttur): "pelo WhatsApp" (o celular do número), "IA", "Automação", o nome de quem
 * respondeu pelo CRM; o evento do card é "sistema" (pílula no meio); a entrada é do lead.
 */
export function quemMandou(m: { direcao: string; autor: string; autor_id?: string | null }, nomes: Readonly<Record<string, string>>): QuemMandou {
  if (m.direcao === "entrada") return { tipo: "lead", rotulo: null };
  if (m.autor === "sistema") return { tipo: "sistema", rotulo: null };
  if (m.autor === "celular") return { tipo: "celular", rotulo: "pelo WhatsApp" };
  if (m.autor === "ia") return { tipo: "ia", rotulo: "IA" };
  if (m.autor === "automacao") return { tipo: "automacao", rotulo: "Automação" };
  return { tipo: "pessoa", rotulo: (m.autor_id && nomes[m.autor_id]) || "Equipe" };
}

/** Para onde o "voltar" do card leva: só caminhos do CRM (?volta=), senão o quadro. */
export function voltaDoCard(volta: string | null | undefined): string {
  const v = (volta ?? "").trim();
  if (v.length > 400 || !/^\/crm(?:[/?#]|$)/.test(v) || /[\\\s]/.test(v)) return "/crm";
  return v;
}

/** O link do card de um lead, guardando de onde a pessoa veio (o quadro com o funil, a lista com a busca). */
export function hrefDoCard(leadId: string, volta?: string | null): string {
  const v = volta ? voltaDoCard(volta) : "/crm";
  return v === "/crm" ? `/crm/leads/${leadId}` : `/crm/leads/${leadId}?volta=${encodeURIComponent(v)}`;
}

const horaCurta = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: FUSO });

/** rotulo: o estado inteiro; curto: o que cabe no topo estreito do card (o inteiro vai no title). */
export type EstadoDaIa = { ligada: boolean; rotulo: string; curto: string };

/** A chave da IA no topo do card: ativa, pausada até hh:mm, desligada neste contato ou na empresa. */
export function estadoDaIaNoLead(lead: { ia_desligada?: boolean | null; ia_pausada_ate?: string | null }, iaDaEmpresaLigada: boolean, agora: Date): EstadoDaIa {
  if (!iaDaEmpresaLigada) return { ligada: false, rotulo: "IA desligada na empresa", curto: "IA desligada" };
  if (lead.ia_desligada) return { ligada: false, rotulo: "IA desligada neste contato", curto: "IA desligada" };
  if (lead.ia_pausada_ate && new Date(lead.ia_pausada_ate).getTime() > agora.getTime()) {
    const ate = horaCurta.format(new Date(lead.ia_pausada_ate));
    return { ligada: false, rotulo: `IA pausada até ${ate}`, curto: `Pausada até ${ate}` };
  }
  return { ligada: true, rotulo: "IA ativa", curto: "IA ativa" };
}
