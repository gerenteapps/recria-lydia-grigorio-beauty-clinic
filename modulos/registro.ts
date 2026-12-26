import { notFound } from "next/navigation";
import { lerConfig } from "@/lib/recria/config";
import type { ConfigDoSistema, ModuloId } from "@/lib/recria/tipos";
import type { ContextoDoPainel, ItemDeAtencao, ItemDeHoje, ItemDeMenu, Kpi, KpiDoPainel, ModuloDoTemplate, PagamentoResumido, QuemPede } from "./tipos";
// Carrega todos os módulos (cada um chama registrarModulo no seu index.ts). Fica aqui, e não só no
// layout da área logada, porque uma Server Action pode rodar num processo recém-iniciado antes de
// qualquer layout: sem o registro, `pode()` cairia em "só admin". O ciclo todos → <módulo> →
// registro é seguro: registrarModulo e o mapa (em globalThis) não dependem da ordem de avaliação.
import "./todos";

// Registro dos módulos. Ligar/desligar é pelo recria.config.json: fora dele, o módulo some do
// menu e a rota dá 404 (exigirModulo no layout do módulo).
//
// Como uma frente registra o seu módulo (3 linhas, em modulos/<id>/index.ts):
//   import { registrarModulo } from "@/modulos/registro";
//   import { manifestoX } from "./manifest";
//   registrarModulo({ ...manifestoX, kpis, hoje });   // e a linha `import "./<id>";` em todos.ts

// Sem `const` de módulo aqui: no ciclo todos → <módulo> → registro, registrarModulo roda antes
// do corpo deste arquivo (TDZ). Function declaration + globalThis não dependem dessa ordem.
function mapa(): Map<ModuloId, ModuloDoTemplate> {
  const global = globalThis as typeof globalThis & { __recriaModulos?: Map<ModuloId, ModuloDoTemplate> };
  global.__recriaModulos ??= new Map();
  return global.__recriaModulos;
}

/** Todos os manifestos registrados, por id (Map vivo). */
export const MANIFESTOS: ReadonlyMap<ModuloId, ModuloDoTemplate> = mapa();

export function registrarModulo(manifesto: ModuloDoTemplate): ModuloDoTemplate {
  mapa().set(manifesto.id, manifesto);
  return manifesto;
}

/** O módulo está ligado no config e as dependências dele também. */
export function moduloHabilitado(id: ModuloId, config: ConfigDoSistema = lerConfig()): boolean {
  if (!config.modulos.includes(id)) return false;
  const manifesto = mapa().get(id);
  return (manifesto?.depende_de ?? []).every((dep) => config.modulos.includes(dep));
}

/** Manifestos ligados, na ordem do menu. */
export function modulosHabilitados(config: ConfigDoSistema = lerConfig()): ModuloDoTemplate[] {
  return [...mapa().values()].filter((m) => moduloHabilitado(m.id, config)).sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"));
}

/**
 * Para o `layout.tsx` de cada módulo: módulo desligado → 404 (notFound). Devolve o manifesto
 * quando registrado (pode ser undefined se o módulo ainda não chamou registrarModulo).
 */
export function exigirModulo(id: ModuloId): ModuloDoTemplate | undefined {
  if (!moduloHabilitado(id)) notFound();
  return mapa().get(id);
}

/**
 * Permissão declarada no manifesto ("crm.lead.apagar": ["admin"]). Regras:
 * sem usuário ou inativo → false; módulo desligado → false; admin → true; uma concessão por pessoa
 * (Administração › Permissões, `usuario.permissoes`) vence o padrão do papel; permissão não
 * declarada → só admin. O banco confere de novo o que libera algo a mais (fn_pode, 0009).
 */
export function pode(usuario: QuemPede | null | undefined, permissao: string): boolean {
  if (!usuario || usuario.ativo === false) return false;
  const [moduloId] = permissao.split(".") as [ModuloId];
  if (!moduloHabilitado(moduloId)) return false;
  if (usuario.papel === "admin") return true;
  const concedida = usuario.permissoes?.[permissao];
  if (concedida !== undefined) return concedida;
  const papeis = mapa().get(moduloId)?.permissoes[permissao];
  return papeis ? papeis.includes(usuario.papel) : false;
}

/**
 * A permissão que abre cada item de menu restrito a um papel (os manifestos só dizem o papel; o
 * contrato é copiado, então o mapa fica aqui). Com ela, uma concessão por pessoa mostra o item.
 */
export const PERMISSAO_DO_ITEM: Record<string, string> = {
  "/crm/funis": "crm.funil.gerenciar",
  "/agenda/regras": "agenda.regra.escrever",
};

/** Itens de menu do módulo visíveis para a pessoa (sem `papeis` = todos; com `papeis`, o papel ou a permissão do item). */
export function itensVisiveis(manifesto: ModuloDoTemplate, quem: QuemPede): ItemDeMenu[] {
  return manifesto.itens_de_menu.filter((item) => {
    if (!item.papeis || item.papeis.includes(quem.papel)) return true;
    const permissao = PERMISSAO_DO_ITEM[item.href];
    return permissao ? pode(quem, permissao) : false;
  });
}

/** Cron esperado por módulo (a 0007_tarefas_cron agenda; aqui só para a tela de Configurações). */
export function tarefasAgendadas(config: ConfigDoSistema = lerConfig()) {
  return modulosHabilitados(config).flatMap((m) => (m.tarefas ?? []).map((t) => ({ modulo: m.id, ...t })));
}

// --- Início ---------------------------------------------------------------------------------

/**
 * Ordem dos 4 números do Início (o brief do workspace): assinantes ativos, receita do período,
 * negócios abertos e tarefas de hoje; os outros (compromissos de hoje, ganhos no mês) só entram
 * quando algum desses módulos está desligado.
 */
const KPIS_PREFERIDOS = ["assinaturas.ativos", "assinaturas.receita", "crm.negocios_abertos", "atividades.hoje", "agenda.hoje", "assinaturas.receita_do_mes", "crm.ganhos_no_mes"];

function posicaoDoKpi(id: string): number {
  const i = KPIS_PREFERIDOS.indexOf(id);
  return i < 0 ? KPIS_PREFERIDOS.length : i;
}

/** Ordem dos blocos de "Pede atenção" (os "Order issues" do ecomflow). */
const ATENCAO_PREFERIDA = ["atividades.atrasadas", "crm.sem_resposta", "assinaturas.pendentes", "agenda.faltas"];

/** Um gancho de módulo nunca derruba o Início: erro ou demora (4 s) viram "nada". */
async function seguro<T>(rotulo: string, fazer: (() => Promise<T>) | undefined, vazio: T, prazoMs = 4_000): Promise<T> {
  if (!fazer) return vazio;
  let relogio: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fazer(),
      new Promise<T>((resolver) => {
        relogio = setTimeout(() => {
          console.warn(`[inicio] ${rotulo} demorou mais de ${prazoMs} ms`);
          resolver(vazio);
        }, prazoMs);
      }),
    ]);
  } catch (e) {
    console.error(`[inicio] ${rotulo}:`, e instanceof Error ? e.message : e);
    return vazio;
  } finally {
    clearTimeout(relogio);
  }
}

/** Um KPI do contrato (sem período) no formato do Início: a variação de texto vira o detalhe. */
function doContrato(k: Kpi): KpiDoPainel {
  return { id: k.id, rotulo: k.rotulo, valor: k.valor, href: k.href, detalhe: k.variacao ? { texto: k.variacao, tom: "neutro" } : undefined };
}

export interface PainelDoInicio {
  /** Até 4 números, na ordem do brief; os módulos desligados simplesmente não aparecem. */
  kpis: KpiDoPainel[];
  hoje: ItemDeHoje[];
  pagamentos: PagamentoResumido[];
  /** Os blocos de "Pede atenção" dos módulos ligados (com zero também: "nada pendente"). */
  atencao: ItemDeAtencao[];
  /** Algum módulo ligado sabe dar "Últimos pagamentos"? (senão o Início mostra o vazio elegante) */
  temPagamentos: boolean;
  temHoje: boolean;
}

/** Junta os ganchos de todos os módulos ligados em paralelo (Promise.all), no período escolhido. */
export async function painelDoInicio(ctx: ContextoDoPainel, config: ConfigDoSistema = lerConfig()): Promise<PainelDoInicio> {
  const modulos = modulosHabilitados(config);
  const [kpis, hoje, pagamentos, atencao] = await Promise.all([
    Promise.all(
      modulos.map((m) =>
        m.painel
          ? seguro(`${m.id}.painel`, () => m.painel!(ctx), [] as KpiDoPainel[])
          : seguro(`${m.id}.kpis`, m.kpis && (async () => (await m.kpis!(ctx)).map(doContrato)), [] as KpiDoPainel[]),
      ),
    ),
    Promise.all(modulos.map((m) => seguro(`${m.id}.hoje`, m.hoje && (() => m.hoje!(ctx)), [] as ItemDeHoje[]))),
    Promise.all(modulos.map((m) => seguro(`${m.id}.ultimosPagamentos`, m.ultimosPagamentos && (() => m.ultimosPagamentos!(ctx, 5)), [] as PagamentoResumido[]))),
    Promise.all(modulos.map((m) => seguro(`${m.id}.atencao`, m.atencao && (() => m.atencao!(ctx)), [] as ItemDeAtencao[]))),
  ]);
  const todosKpis = kpis.flat().filter((k): k is KpiDoPainel => Boolean(k && k.id && k.rotulo));
  const unicos = [...new Map(todosKpis.map((k) => [k.id, k])).values()];
  const posicaoDaAtencao = (id: string) => (ATENCAO_PREFERIDA.indexOf(id) + ATENCAO_PREFERIDA.length + 1) % (ATENCAO_PREFERIDA.length + 1);
  return {
    kpis: unicos.map((k, i) => ({ k, i })).sort((a, b) => posicaoDoKpi(a.k.id) - posicaoDoKpi(b.k.id) || a.i - b.i).slice(0, 4).map(({ k }) => k),
    hoje: hoje.flat().sort((a, b) => (a.hora ?? "").localeCompare(b.hora ?? "")).slice(0, 12),
    pagamentos: pagamentos.flat().sort((a, b) => b.data.localeCompare(a.data)).slice(0, 5),
    atencao: atencao.flat().sort((a, b) => posicaoDaAtencao(a.id) - posicaoDaAtencao(b.id)).slice(0, 4),
    temPagamentos: modulos.some((m) => Boolean(m.ultimosPagamentos)),
    temHoje: modulos.some((m) => Boolean(m.hoje)),
  };
}
