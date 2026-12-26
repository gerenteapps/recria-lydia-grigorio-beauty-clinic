import Link from "@/components/ui/link";
import { lerConfig } from "@/lib/recria/config";
import { iniciaisDaMarca, temLogoEmArquivo } from "@/lib/recria/marca";
import type { ConfigDoSistema } from "@/lib/recria/tipos";
import { cn } from "@/lib/utils";

// A marca do sistema gerado, do recria.config.json (plano de 06/12/2026, decisão 3):
// - Logo em arquivo: a de dia (public/logo.*) no claro e a de noite (public/logo-escuro.*) no
//   escuro. As duas vão no HTML e o CSS mostra uma (dark:hidden / hidden dark:block), como o
//   SimboloDaMarca do Studio. Sem a de noite vale `sem_escuro`: "placa" (padrão) põe uma placa clara
//   atrás da de dia; "branca" pinta a de dia de branco (brightness(0) invert(1)).
// - O dark do template não vaza para um [data-tema="claro"] aninhado: as telas públicas e a 404
//   (claro forçado) ficam sempre com a de dia, e a caixa escura da Aparência mostra a de noite.
// - Sem arquivo: o símbolo (public/simbolo.*) ou o monograma de 2 letras em CSS (as mesmas do ícone
//   da aba, `iniciaisDaMarca`), com o nome ao lado. Com `nome_na_logo`, o nome não se repete.
// - `soSimbolo` (menu lateral recolhido): só o símbolo, ou o monograma.
// Cantos (DESIGN.md §8.1): monograma e placa do símbolo com rounded-tile (% do lado, como o tile de
// ícone); a placa clara da logo, larga, com rounded-controle (um % faria cantos elípticos).
// O nome vai sempre no aria-label. A coluna `empresa.logo_url` do banco não é desenhada: a marca é a
// do config, que passou pelo limparSvg e é servida com CSP própria; uma URL solta no banco, não.

type LogoDoConfig = ConfigDoSistema["logo"];

const TAMANHOS = {
  md: { logo: "h-7 max-w-40", tile: "size-7", letras: "text-[11px]", nome: "text-[15px]", gap: "gap-2.5" },
  lg: { logo: "h-10 max-w-56", tile: "size-10", letras: "text-[15px]", nome: "text-[22px]", gap: "gap-3" },
} as const;

type Tamanho = (typeof TAMANHOS)[keyof typeof TAMANHOS];

export function Marca({
  className,
  href = "/",
  compacta = false,
  soSimbolo = false,
  tamanho = "md",
}: {
  className?: string;
  /** Destino do link; `null` desenha só a marca, sem link (prévias da Aparência). */
  href?: string | null;
  /** Esconde o texto em telas pequenas. */
  compacta?: boolean;
  soSimbolo?: boolean;
  tamanho?: keyof typeof TAMANHOS;
}) {
  const { nome, logo } = lerConfig();
  const t = TAMANHOS[tamanho];
  const texto = logo.texto?.trim() || nome;
  const comLogo = !soSimbolo && temLogoEmArquivo(logo);
  const mostrarNome = !soSimbolo && !(comLogo && logo.nome_na_logo);
  const conteudo = (
    <>
      {comLogo ? <LogoDiaENoite logo={logo} t={t} /> : <SimboloOuMonograma logo={logo} texto={texto} t={t} />}
      {mostrarNome && <span className={cn("truncate font-titulos font-medium tracking-[-0.02em] text-texto", t.nome, compacta && "hidden sm:inline")}>{texto}</span>}
    </>
  );
  const classes = cn("inline-flex min-w-0 items-center", t.gap, className);
  if (href === null) {
    return (
      <span role="img" aria-label={nome} className={classes}>
        {conteudo}
      </span>
    );
  }
  return (
    <Link href={href} aria-label={nome} title={nome} className={cn(classes, "rounded-controle focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-anel-foco")}>
      {conteudo}
    </Link>
  );
}

function LogoDiaENoite({ logo, t }: { logo: LogoDoConfig & { caminho: string }; t: Tamanho }) {
  // logo local gerada pela Recr.ia (svg/png): <img> simples, sem otimização do next/image
  const imagem = cn("block w-auto shrink-0 object-contain object-left", t.logo);
  if (logo.caminho_escuro) {
    return (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element -- logo local gerada (svg/png) */}
        <img src={logo.caminho} alt="" className={cn(imagem, "dark:hidden")} />
        {/* eslint-disable-next-line @next/next/no-img-element -- logo local gerada (svg/png) */}
        <img src={logo.caminho_escuro} alt="" className={cn(imagem, "hidden dark:block")} />
      </>
    );
  }
  if (logo.sem_escuro === "branca") {
    // eslint-disable-next-line @next/next/no-img-element -- logo local gerada (svg/png)
    return <img src={logo.caminho} alt="" className={cn(imagem, "dark:brightness-0 dark:invert")} />;
  }
  return (
    <span className="inline-flex shrink-0 items-center dark:rounded-controle dark:bg-white dark:px-2 dark:py-1">
      {/* eslint-disable-next-line @next/next/no-img-element -- logo local gerada (svg/png) */}
      <img src={logo.caminho} alt="" className={imagem} />
    </span>
  );
}

function SimboloOuMonograma({ logo, texto, t }: { logo: LogoDoConfig; texto: string; t: Tamanho }) {
  if (logo.caminho_simbolo) {
    const branca = logo.sem_escuro === "branca";
    // o símbolo tem uma versão só: no escuro, um fundo claro (ou branco por filtro, se for a escolha)
    return (
      <span className={cn("grid shrink-0 place-items-center", t.tile, !branca && "dark:rounded-tile dark:bg-white dark:p-0.5")}>
        {/* eslint-disable-next-line @next/next/no-img-element -- símbolo local gerado (svg/png) */}
        <img src={logo.caminho_simbolo} alt="" className={cn("size-full object-contain", branca && "dark:brightness-0 dark:invert")} />
      </span>
    );
  }
  return (
    <span aria-hidden className={cn("grid shrink-0 place-items-center rounded-tile bg-primario font-titulos leading-none font-semibold tracking-[-0.02em] text-sobre-primario", t.tile, t.letras)}>
      {iniciaisDaMarca(texto)}
    </span>
  );
}
