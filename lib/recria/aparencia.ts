// A aparência ao vivo (T10 da VSL, 0011_aparencia): a linha que o Studio grava com as variáveis de cor,
// cantos, espaçamento e sombra; o layout aplica por cima do app/tema.css, sem deploy. Nada aqui confia
// na linha: só nomes de uma lista fechada e valores que casam com o formato de cada um entram no CSS
// (sem "<", "{", "}" ou ";" possíveis), e qualquer erro de leitura vale "sem aparência" (fica o tema.css).

/** Cores: hex de 3 a 8 dígitos ou rgb/rgba com números. */
const COR = /^(#[0-9a-fA-F]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d{1,4})\s*)?\))$/;
/** Medidas: 0 ou um número com px, rem, em ou %. */
const MEDIDA = /^(0|\d{1,3}(\.\d{1,3})?(px|rem|em|%))$/;
/** Sombras: 2 a 4 medidas e uma cor rgb/rgba ("0 12px 30px -22px rgba(25, 48, 34, 0.19)"). */
const SOMBRA = /^((-?\d{1,3}(\.\d{1,3})?(px)?)\s+){2,4}rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d{1,4})\s*)?\)$/;

const CORES = ["--primario", "--primario-hover", "--primario-brilho", "--primario-texto", "--sobre-primario", "--acento", "--fundo", "--fundo-raiz", "--superficie", "--superficie-2", "--borda", "--borda-forte", "--borda-campo", "--texto", "--texto-secundario"] as const;
const MEDIDAS = ["--raio", "--raio-controle", "--raio-botao", "--raio-cartao", "--raio-dentro", "--raio-selo", "--raio-chip", "--raio-tile", "--respiro-cartao", "--espaco"] as const;
const SOMBRAS = ["--sombra-cartao", "--sombra-no", "--sombra-flutuante"] as const;

const FORMATO = new Map<string, RegExp>([...CORES.map((n) => [n, COR] as const), ...MEDIDAS.map((n) => [n, MEDIDA] as const), ...SOMBRAS.map((n) => [n, SOMBRA] as const)]);

/** Os nomes que a aparência ao vivo pode trocar (as fontes ficam no deploy: são arquivos). */
export const VARIAVEIS_DA_APARENCIA: readonly string[] = [...FORMATO.keys()];

export interface LinhaDaAparencia {
  variaveis_claro: unknown;
  variaveis_escuro: unknown;
  tema_padrao: unknown;
}

/** Só os pares válidos (nome da lista + valor no formato dele), na ordem da lista. */
export function variaveisValidas(bruto: unknown): [string, string][] {
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return [];
  const o = bruto as Record<string, unknown>;
  const saida: [string, string][] = [];
  for (const [nome, formato] of FORMATO) {
    const valor = o[nome];
    if (typeof valor !== "string") continue;
    const v = valor.trim();
    if (v.length <= 80 && formato.test(v)) saida.push([nome, v]);
  }
  return saida;
}

const SELETOR_CLARO = ':root:root:root, [data-tema="claro"][data-tema="claro"][data-tema="claro"]';
const SELETOR_ESCURO = '.dark.dark.dark, [data-tema="escuro"][data-tema="escuro"][data-tema="escuro"]';

/** O CSS da aparência (um bloco por modo, mais forte que o do tema.css), ou "" quando não há nada válido. */
export function cssDaAparencia(linha: LinhaDaAparencia | null): string {
  if (!linha) return "";
  const claro = variaveisValidas(linha.variaveis_claro);
  const escuro = variaveisValidas(linha.variaveis_escuro);
  const bloco = (seletor: string, vars: [string, string][]) => (vars.length ? `${seletor}{${vars.map(([k, v]) => `${k}:${v}`).join(";")}}` : "");
  return `${bloco(SELETOR_CLARO, claro)}${bloco(SELETOR_ESCURO, escuro)}`;
}

export function temaPadraoDaAparencia(linha: LinhaDaAparencia | null): "claro" | "escuro" | null {
  return linha?.tema_padrao === "claro" || linha?.tema_padrao === "escuro" ? linha.tema_padrao : null;
}
