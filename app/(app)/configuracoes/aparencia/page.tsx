import type { Metadata } from "next";
import { ArrowUpRight, ExternalLink } from "lucide-react";
import { AbasDeConfiguracoes } from "@/components/layout/AbasDoModulo";
import { Cabecalho } from "@/components/layout/Cabecalho";
import { Marca } from "@/components/layout/Marca";
import { Secao } from "@/components/configuracoes/Secao";
import { exigirAdmin } from "@/lib/auth/sessao";
import { lerConfig } from "@/lib/recria/config";
import { descricaoDaNoite, descricaoDoDia, iniciaisDaMarca, temLogoEmArquivo } from "@/lib/recria/marca";
import { urlDoStudio } from "@/lib/seguranca/site";

export const metadata: Metadata = { title: "Aparência" };

/** Pares antigos (specs de antes da biblioteca de fontes): sem `tema.fontes`, mostra o nome do par. */
const PARES: Record<string, string> = { amplo: "Amplo", editorial: "Editorial", flex: "Flexível", tecnico: "Técnico", classico: "Clássico" };

// As amostras pintam com as variáveis do tema (app/tema.css), nunca com hex no componente.
const CORES = [
  { nome: "Botão principal", variavel: "--primario", chave: "primario" },
  { nome: "Botão ao passar o mouse", variavel: "--primario-hover", chave: "primario_hover" },
  { nome: "Texto sobre o botão", variavel: "--sobre-primario", chave: "sobre_primario" },
  { nome: "Texto de destaque", variavel: "--primario-texto", chave: "primario_texto_claro" },
  { nome: "Brilho", variavel: "--primario-brilho", chave: "primario_brilho" },
  { nome: "Acento", variavel: "--acento", chave: "acento" },
] as const;

// Os neutros do tema claro, tingidos pela sua cor (o fundo, as superfícies brancas, a linha e os textos).
const NEUTROS = [
  { nome: "Fundo", variavel: "--fundo" },
  { nome: "Superfície", variavel: "--superficie" },
  { nome: "Superfície rebaixada", variavel: "--superficie-2" },
  { nome: "Linha", variavel: "--borda" },
  { nome: "Texto", variavel: "--texto" },
  { nome: "Texto de apoio", variavel: "--texto-secundario" },
] as const;

// Cantos concêntricos (DESIGN.md §8.1): os itens de lista dentro do cartão da seção usam
// rounded-dentro, e a amostra de cor dentro de um item desconta o recuo dele (p-2 = 8 px) e a borda
// (1 px), com piso de 2 px. A caixa que guarda controles ou tiles (a prévia com botões, as caixas da
// logo com o monograma) é cartão: rounded-cartao com respiro-cartao-compacto.
const ITEM = "rounded-dentro border border-borda";
const CAIXA = "rounded-cartao border border-borda respiro-cartao-compacto";
const AMOSTRA = "shrink-0 rounded-[max(2px,calc(var(--raio-dentro)-9px))] border border-borda";
const ROTULO = "text-[11px] font-medium tracking-[0.08em] text-texto-secundario uppercase";

// Configurações › Aparência (admin): só leitura. Mostra o tema claro como ele é (uma prévia viva com
// as variáveis do tema.css, presa no claro), as fontes, os cantos, a logo de dia e de noite e os
// tokens do recria.config.json, gerados pela Recr.ia; mudar = pedir à Recr.ia (novo commit e deploy).
export default async function PaginaAparencia() {
  await exigirAdmin();
  const { tema, logo, nome } = lerConfig();
  const fontes = tema.fontes;
  const texto = logo.texto?.trim() || nome;
  const comLogo = temLogoEmArquivo(logo);
  return (
    <div className="space-y-6">
      <Cabecalho modulo="Configurações" abas={<AbasDeConfiguracoes />} titulo="Aparência" subtitulo="Cores, fontes, cantos e logo do seu sistema." />

      <Secao id="tema-claro" titulo="Tema claro" texto="O tema que abre o sistema: fundo claro, superfícies brancas, linhas finas e a sua cor nos botões e destaques.">
        <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
          <div data-tema="claro" className={`${CAIXA} bg-superficie shadow-cartao`} aria-label="Prévia do tema claro" role="img">
            <p className="flex items-center gap-[9px] text-[11px] font-medium tracking-[0.1em] text-primario-texto uppercase">
              <span aria-hidden className="size-1.5 rounded-full bg-primario" /> Prévia
            </p>
            <p className="mt-1.5 font-titulos text-[22px] leading-tight font-normal tracking-[-0.03em] text-texto">{nome}</p>
            <p className="mt-1 text-sm text-texto-secundario">Assim ficam os cartões, os textos e os botões.</p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <span className="inline-flex h-9 items-center rounded-controle bg-primario px-3.5 text-[13px] font-medium text-sobre-primario shadow-botao">Botão principal</span>
              <span className="inline-flex h-9 items-center rounded-controle border border-borda-forte bg-superficie px-3.5 text-[13px] font-medium text-texto">Secundário</span>
              <span className="inline-flex items-center gap-1 text-[13px] font-medium text-primario-texto">
                Link <ArrowUpRight className="size-3.5" aria-hidden />
              </span>
            </div>
            <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-medium">
              <span className="rounded-selo border border-sucesso/25 bg-sucesso/10 px-2 py-0.5 text-sucesso-texto">Pago</span>
              <span className="rounded-selo border border-aviso/25 bg-aviso/10 px-2 py-0.5 text-aviso-texto">Pendente</span>
              <span className="rounded-selo border border-erro/25 bg-erro/10 px-2 py-0.5 text-erro-texto">Vencido</span>
            </div>
          </div>
          <ul data-tema="claro" className="grid grid-cols-2 gap-2 self-start">
            {NEUTROS.map((n) => (
              <li key={n.variavel} className={`${ITEM} flex items-center gap-2.5 bg-superficie p-2`}>
                <span className={`${AMOSTRA} size-8`} style={{ background: `var(${n.variavel})` }} aria-hidden />
                <span className="min-w-0 text-[13px] font-medium text-texto">{n.nome}</span>
              </li>
            ))}
          </ul>
        </div>
      </Secao>

      <Secao id="cores" titulo="Sua cor" texto="Derivada da cor que você escolheu na Recr.ia, com o texto do botão sempre legível (contraste de 4,5:1 ou mais).">
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {CORES.map((a) => (
            <li key={a.variavel} className={`${ITEM} flex items-center gap-3 p-2`}>
              <span className={`${AMOSTRA} size-10`} style={{ background: `var(${a.variavel})` }} aria-hidden />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-texto">{a.nome}</span>
                <span className="block text-xs text-texto-secundario uppercase tabular-nums">{tema[a.chave]}</span>
              </span>
            </li>
          ))}
        </ul>
      </Secao>

      <Secao id="tipografia" titulo="Fontes, cantos e tema">
        <dl className="grid grid-cols-1 gap-5 sm:grid-cols-3">
          <div className="min-w-0">
            <dt className={ROTULO}>Fontes</dt>
            {fontes ? (
              <>
                <dd className="mt-1 truncate font-titulos text-xl font-normal tracking-[-0.02em] text-texto">{fontes.titulos.nome}</dd>
                <dd className="text-sm text-texto-secundario">nos títulos</dd>
                <dd className="mt-2 truncate font-texto text-base text-texto">{fontes.texto.nome}</dd>
                <dd className="text-sm text-texto-secundario">no texto corrido</dd>
                {fontes.mono && (
                  <>
                    <dd className="mt-2 truncate font-mono text-sm text-texto">{fontes.mono.nome}</dd>
                    <dd className="text-sm text-texto-secundario">nos números e códigos</dd>
                  </>
                )}
              </>
            ) : (
              <>
                <dd className="mt-1 font-titulos text-xl font-normal tracking-[-0.02em] text-texto">Par {PARES[tema.par_de_fontes] ?? tema.par_de_fontes}</dd>
                <dd className="text-sm text-texto-secundario">Texto corrido assim, na fonte do sistema.</dd>
              </>
            )}
          </div>
          <div>
            <dt className={ROTULO}>Cantos</dt>
            <dd className="mt-1 flex items-center gap-2 text-sm text-texto">
              <span className="size-8 rounded-controle border-2 border-primario" aria-hidden /> {tema.raio_px} px
            </dd>
          </div>
          <div>
            <dt className={ROTULO}>Tema ao abrir</dt>
            <dd className="mt-1 text-sm text-texto">
              {tema.tema_padrao === "claro" ? "Claro" : "Escuro"} · densidade {tema.densidade === "compacta" ? "compacta" : "confortável"}
            </dd>
            <dd className="text-sm text-texto-secundario">O escuro continua no menu da sua conta.</dd>
          </div>
        </dl>
      </Secao>

      <Secao id="logo" titulo="Logo" texto={comLogo ? "As duas vão no sistema, e o tema de quem usa (claro ou escuro) escolhe qual aparece." : "A marca em texto se ajusta ao tema de quem usa, claro ou escuro."}>
        <div className="grid gap-3 sm:grid-cols-2">
          <figure data-tema="claro" className={`${CAIXA} flex min-h-36 flex-col justify-between gap-5 bg-fundo`}>
            <Marca tamanho="lg" href={null} />
            <figcaption className="text-xs text-texto-secundario">
              <span className="font-medium text-texto">Dia</span> · {descricaoDoDia(logo)}
            </figcaption>
          </figure>
          <figure data-tema="escuro" className={`${CAIXA} flex min-h-36 flex-col justify-between gap-5 bg-fundo`}>
            <Marca tamanho="lg" href={null} />
            <figcaption className="text-xs text-texto-secundario">
              <span className="font-medium text-texto">Noite</span> · {descricaoDaNoite(logo)}
            </figcaption>
          </figure>
        </div>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2">
          <li className="flex items-center gap-3">
            <Marca soSimbolo tamanho="lg" href={null} />
            <div className="min-w-0">
              <p className="text-sm font-medium text-texto">Ícone da aba e do celular</p>
              <p className="text-xs text-texto-secundario">{logo.caminho_simbolo ? "O símbolo que você enviou." : `As iniciais ${iniciaisDaMarca(texto)} na sua cor.`}</p>
            </div>
          </li>
          <li className="flex items-center gap-3">
            {comLogo && logo.caminho_email && (
              // eslint-disable-next-line @next/next/no-img-element -- PNG local gerado pela Recr.ia para os e-mails
              <img src={logo.caminho_email} alt="" className="h-10 w-auto max-w-40 shrink-0 rounded-dentro border border-borda" />
            )}
            <div className="min-w-0">
              <p className="text-sm font-medium text-texto">Nos e-mails</p>
              <p className="text-xs text-texto-secundario">{comLogo && logo.caminho_email ? "A logo de dia em PNG, sobre fundo branco." : `O nome ${texto} em texto, no topo da mensagem.`}</p>
            </div>
          </li>
        </ul>
      </Secao>

      <p className="flex flex-wrap items-center gap-2 text-sm text-texto-secundario">
        Quer outra cor, fonte ou logo? Mude pela Recr.ia: ela refaz o sistema e publica de novo.
        <a href={`${urlDoStudio()}/meu-sistema`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 font-medium text-primario-texto underline underline-offset-4">
          Abrir a Recr.ia <ExternalLink className="size-4" aria-hidden />
        </a>
      </p>
    </div>
  );
}
