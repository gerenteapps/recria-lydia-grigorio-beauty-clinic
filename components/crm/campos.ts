// Classes dos campos nativos do CRM (select e textarea não estão no kit shadcn): mesma altura de
// toque (44 px), raio do controle (DESIGN.md §8.1) e foco do Input do kit. Sem cor fixa: só tokens.
export const CLASSE_CAMPO =
  "h-11 w-full min-w-0 rounded-controle border border-input bg-transparent px-3 text-base outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive md:text-sm dark:bg-input/30 *:bg-popover *:text-popover-foreground";

export const CLASSE_AREA =
  "min-h-24 w-full min-w-0 rounded-controle border border-input bg-transparent px-3 py-2 text-base outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 md:text-sm dark:bg-input/30";

/** Pessoa da equipe para seletores de responsável (só o que o cliente precisa). */
export interface PessoaDaEquipe {
  id: string;
  nome: string;
  ativo: boolean;
}

/** Monta a URL atual trocando/limpando parâmetros (null apaga). */
export function comParametros(caminho: string, atuais: URLSearchParams | Record<string, string | undefined>, mudancas: Record<string, string | null>): string {
  const q = new URLSearchParams(atuais instanceof URLSearchParams ? atuais : Object.entries(atuais).filter((e): e is [string, string] => typeof e[1] === "string"));
  for (const [chave, valor] of Object.entries(mudancas)) {
    if (valor === null || valor === "") q.delete(chave);
    else q.set(chave, valor);
  }
  const texto = q.toString();
  return texto ? `${caminho}?${texto}` : caminho;
}
