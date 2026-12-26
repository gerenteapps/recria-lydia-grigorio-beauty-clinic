// Classes dos campos nativos do editor (select, textarea, checkbox): mesma linguagem do Input
// do kit (44 px, raio do botão, 16 px no celular). Só tokens; nenhum hex.
export const CAMPO =
  "h-11 w-full min-w-0 rounded-controle border border-input bg-superficie/50 px-3 text-base text-foreground outline-none transition-[border-color,box-shadow] duration-(--dur-1) focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-erro md:text-sm dark:bg-superficie-2/40";
export const AREA = `${CAMPO} h-auto min-h-24 py-2`;
export const CAIXA = "size-5 shrink-0 accent-primario";
export const ROTULO = "text-sm font-medium";
export const AJUDA = "text-pequeno text-muted-foreground";
