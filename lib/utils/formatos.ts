// Formatos em pt-BR usados nas telas. Puros, sem dependência: dão para testar em Node.

const FUSO = "America/Sao_Paulo";

/** "Mariana Lopes" → "ML"; "" → "?" */
export function iniciais(nome: string | null | undefined): string {
  const partes = (nome ?? "").trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  const primeira = partes[0]?.[0] ?? "";
  const ultima = partes.length > 1 ? partes[partes.length - 1]?.[0] ?? "" : "";
  return (primeira + ultima).toUpperCase();
}

/** 970000 → "R$ 9.700,00" */
export function moeda(centavos: number | null | undefined, opcoes: { semCentavos?: boolean } = {}): string {
  const valor = (Number(centavos) || 0) / 100;
  return valor.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: opcoes.semCentavos ? 0 : 2,
    maximumFractionDigits: opcoes.semCentavos ? 0 : 2,
  });
}

/** "R$ 1.234,56" / "1234,56" / "1234.56" → 123456 (centavos). Inválido → null. */
export function centavosDoTexto(texto: string | null | undefined): number | null {
  const bruto = (texto ?? "").trim();
  if (!bruto) return 0;
  const limpo = bruto.replace(/[^\d,.-]/g, "");
  // último separador decide o decimal: "1.234,56" → "1234.56"; "1234.56" → "1234.56"
  const semMilhar = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  const n = Number(semMilhar);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export function dataCurta(iso: string | Date | null | undefined): string {
  if (!iso) return "";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short", timeZone: FUSO }).replace(".", "");
}

export function dataHora(iso: string | Date | null | undefined): string {
  if (!iso) return "";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: FUSO });
}

export function hora(iso: string | Date | null | undefined): string {
  if (!iso) return "";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: FUSO });
}

/** "agora", "há 5 min", "há 3 h", "há 2 dias", "há 3 meses". */
export function tempoRelativo(iso: string | Date | null | undefined, agora: Date = new Date()): string {
  if (!iso) return "";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "";
  const seg = Math.round((agora.getTime() - d.getTime()) / 1000);
  if (seg < 45) return "agora";
  const min = Math.round(seg / 60);
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const dias = Math.round(h / 24);
  if (dias < 30) return `há ${dias} ${dias === 1 ? "dia" : "dias"}`;
  const meses = Math.round(dias / 30);
  if (meses < 12) return `há ${meses} ${meses === 1 ? "mês" : "meses"}`;
  const anos = Math.round(meses / 12);
  return `há ${anos} ${anos === 1 ? "ano" : "anos"}`;
}

/** "há 3 dias" sem o "há": para "nesta etapa há …" use tempoRelativo; aqui "3 dias". */
export function duracaoDesde(iso: string | Date | null | undefined, agora: Date = new Date()): string {
  return tempoRelativo(iso, agora).replace(/^há /, "");
}

/** Saudação pela hora de São Paulo. */
export function saudacao(agora: Date = new Date()): string {
  const h = Number(agora.toLocaleTimeString("pt-BR", { hour: "2-digit", hour12: false, timeZone: FUSO }).slice(0, 2));
  if (h < 5) return "Boa noite";
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
}

/** Primeiro nome para a saudação. */
export function primeiroNome(nome: string | null | undefined): string {
  return (nome ?? "").trim().split(/\s+/)[0] ?? "";
}

/** Telefone BR para exibição: +5511988880001 → (11) 98888-0001; outros ficam como vieram. */
export function telefoneBonito(telefone: string | null | undefined): string {
  const t = (telefone ?? "").trim();
  const m = /^\+?55(\d{2})(\d{4,5})(\d{4})$/.exec(t.replace(/\D/g, "").replace(/^(?!55)/, "55"));
  if (t && m) return `(${m[1]}) ${m[2]}-${m[3]}`;
  return t;
}

/** Guarda o telefone só com dígitos e +; vazio → null. */
export function telefoneLimpo(valor: string | null | undefined): string | null {
  const digitos = (valor ?? "").replace(/[^\d+]/g, "");
  if (!digitos) return null;
  const soDigitos = digitos.replace(/\D/g, "");
  if (soDigitos.length < 8 || soDigitos.length > 15) return null;
  // DDD + número (10 ou 11 dígitos) vira +55…
  if (!digitos.startsWith("+") && (soDigitos.length === 10 || soDigitos.length === 11)) return `+55${soDigitos}`;
  return digitos.startsWith("+") ? `+${soDigitos}` : soDigitos;
}

export function plural(n: number, singular: string, pluralForma: string): string {
  return `${n} ${n === 1 ? singular : pluralForma}`;
}

/**
 * Artigo antes do nome da empresa ("a Clínica…", "o Estúdio…"), o mesmo critério da miniatura do
 * Studio (`components/previa/dados.ts`); sem artigo quando a primeira palavra não diz o gênero.
 */
export function comArtigo(nome: string): string {
  const limpo = nome.trim();
  const primeira = limpo.split(/\s+/)[0]?.toLowerCase() ?? "";
  if (/^(cl[ií]nica|escola|academia|consultoria|loja|ag[eê]ncia|casa|barbearia|padaria|confeitaria)$/.test(primeira)) return `a ${limpo}`;
  if (/^(est[uú]dio|espa[cç]o|instituto|centro|consult[oó]rio|ateli[eê]|sal[aã]o|restaurante|escrit[oó]rio)$/.test(primeira)) return `o ${limpo}`;
  return limpo;
}
