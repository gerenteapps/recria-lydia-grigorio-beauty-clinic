import type { ConfigDoSistema } from "./tipos";

// Regras da marca do sistema que o template usa sem o @recria/gerador (o template é autocontido).
// Funções puras: valem na Marca, na Aparência e nos testes.

type LogoDoConfig = ConfigDoSistema["logo"];

/**
 * As 2 letras do monograma: as MESMAS do ícone da aba que o gerador desenha
 * (packages/gerador/src/modelos/monograma.ts, `iniciais`); mude as duas juntas. Uma palavra: as 2
 * primeiras letras ("Loja" → "LO"); mais de uma: a primeira da primeira e a da última.
 */
export function iniciaisDaMarca(nome: string): string {
  const palavras = nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  const primeira = palavras[0];
  const ultima = palavras[palavras.length - 1];
  if (!primeira || !ultima) return "R";
  if (palavras.length === 1) return primeira.slice(0, 2).toUpperCase();
  return (primeira.charAt(0) + ultima.charAt(0)).toUpperCase();
}

/** A logo em arquivo (versão de dia) existe? Sem ela, a marca é o símbolo ou o monograma, com o nome. */
export function temLogoEmArquivo(logo: LogoDoConfig): logo is LogoDoConfig & { caminho: string } {
  return logo.modo === "arquivo" && Boolean(logo.caminho);
}

/** Como a marca fica no tema escuro (Configurações › Aparência). */
export function descricaoDaNoite(logo: LogoDoConfig): string {
  if (!temLogoEmArquivo(logo)) return logo.caminho_simbolo ? "O símbolo ganha um fundo claro e o nome fica claro." : "O monograma e o nome se ajustam ao fundo escuro.";
  if (logo.caminho_escuro) return "Uma versão própria para o fundo escuro.";
  if (logo.sem_escuro === "branca") return "A logo de dia pintada de branco.";
  return "A logo de dia sobre uma placa clara.";
}

export function descricaoDoDia(logo: LogoDoConfig): string {
  if (temLogoEmArquivo(logo)) return logo.nome_na_logo ? "A logo que você enviou, que já traz o nome." : "A logo que você enviou, com o nome ao lado.";
  return logo.caminho_simbolo ? "O símbolo que você enviou, com o nome ao lado." : "As iniciais na sua cor, com o nome ao lado.";
}
