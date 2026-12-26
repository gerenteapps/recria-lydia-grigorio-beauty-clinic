"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Loader2, Power, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { errosDe, LIMITES, problemasDoNome, validarDefinicao } from "@/lib/automacoes/definicao";
import { fraseDaAutomacao } from "@/lib/automacoes/frase";
import type { Definicao, Problema, StatusDaAutomacao } from "@/lib/automacoes/tipos";
import { salvarAutomacao } from "@/modulos/automacoes/acoes";
import type { OpcoesDoEditor } from "@/modulos/automacoes/tipos";
import { cn } from "@/lib/utils";
import { AJUDA, AREA, CAMPO } from "./campos";
import { SecaoEntao } from "./SecaoEntao";
import { SecaoQuando } from "./SecaoQuando";
import { SecaoSe } from "./SecaoSe";
import { Campo } from "./Seletores";
import { TestarComUmLead } from "./TestarComUmLead";

// Editor em etapas: 1 Quando (gatilho) → 2 Se (condições, opcional) → 3 Então (passos) →
// 4 Revisar (nome, opções, teste com um lead, salvar). Uma etapa por tela, inclusive no
// celular; a frase "Quando … → …" no topo acompanha cada mudança. A validação roda ao vivo
// (a mesma do servidor) e o servidor confere de novo ao salvar.

const ETAPAS = [
  { id: "quando", rotulo: "Quando" },
  { id: "se", rotulo: "Se" },
  { id: "entao", rotulo: "Então" },
  { id: "revisar", rotulo: "Revisar" },
] as const;

const DA_ETAPA = (caminho: string): number => (caminho.startsWith("gatilho") ? 0 : caminho.startsWith("condicoes") ? 1 : caminho.startsWith("passos") ? 2 : 3);

export interface AutomacaoInicial {
  id: string | null;
  nome: string;
  descricao: string | null;
  status: StatusDaAutomacao;
  versao: number | null;
  definicao: Definicao;
}

export function Editor({ inicial, opcoes }: { inicial: AutomacaoInicial; opcoes: OpcoesDoEditor }) {
  const router = useRouter();
  const [def, setDef] = useState<Definicao>(inicial.definicao);
  const [nome, setNome] = useState(inicial.nome);
  const [descricao, setDescricao] = useState(inicial.descricao ?? "");
  const [etapa, setEtapa] = useState(inicial.id ? 2 : 0);
  const [salvando, iniciar] = useTransition();

  const nomes = useMemo(
    () => ({
      etapas: new Map(opcoes.funis.flatMap((f) => f.etapas.map((e) => [e.id, e.nome] as const))),
      funis: new Map(opcoes.funis.map((f) => [f.id, f.nome] as const)),
      usuarios: new Map(opcoes.usuarios.map((u) => [u.id, u.nome] as const)),
    }),
    [opcoes],
  );
  const frase = fraseDaAutomacao(def, nomes);
  const problemas: Problema[] = useMemo(() => [...validarDefinicao(def, { nivel: "completa" }), ...problemasDoNome(nome, descricao)], [def, nome, descricao]);
  const erros = errosDe(problemas);
  const errosPorEtapa = ETAPAS.map((_, i) => erros.filter((p) => DA_ETAPA(p.caminho) === i).length);
  const ativa = inicial.status === "ativa";

  function salvar(status: "rascunho" | "ativa" | null) {
    iniciar(async () => {
      const r = await salvarAutomacao({ id: inicial.id, nome, descricao: descricao || null, definicao: def, status, versaoEsperada: inicial.versao });
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      toast.success(r.dados.status === "ativa" ? "Automação salva e ligada." : "Automação salva.");
      router.push("/automacoes");
      router.refresh();
    });
  }

  const proxima = () => setEtapa((e) => Math.min(e + 1, ETAPAS.length - 1));
  const anterior = () => setEtapa((e) => Math.max(e - 1, 0));

  return (
    <div className="flex flex-col gap-5">
      <section aria-label="Resumo da automação" className="respiro-cartao rounded-cartao border bg-primario/5">
        <p className="rotulo mb-1 text-muted-foreground">Como fica</p>
        <p className="text-corpo font-medium" data-testid="frase-da-automacao">
          {frase}
        </p>
      </section>

      <nav aria-label="Etapas do editor">
        <ol className="grid grid-cols-4 gap-1">
          {ETAPAS.map((e, i) => (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => setEtapa(i)}
                aria-current={etapa === i ? "step" : undefined}
                className={cn(
                  "flex min-h-11 w-full flex-col items-center justify-center rounded-controle border px-1 text-sm transition-colors duration-(--dur-1) focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40 sm:flex-row sm:gap-2",
                  etapa === i ? "border-primario bg-primario/10 font-medium text-foreground" : "text-muted-foreground hover:bg-superficie-2",
                )}
              >
                <span className="font-mono text-pequeno">{i + 1}</span>
                <span>{e.rotulo}</span>
                {errosPorEtapa[i]! > 0 && etapa !== i && <span className="size-2 rounded-full bg-erro" aria-label="com pendência" />}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <section aria-labelledby="titulo-etapa" className="flex flex-col gap-4">
        <h2 id="titulo-etapa" className="font-titulos text-h3">
          {etapa === 0 ? "Quando isto acontecer…" : etapa === 1 ? "Se o lead…" : etapa === 2 ? "Então faça…" : "Revisar e salvar"}
        </h2>
        {etapa === 0 && <SecaoQuando gatilho={def.gatilho} aoMudar={(gatilho) => setDef((d) => ({ ...d, gatilho }))} opcoes={opcoes} problemas={problemas} />}
        {etapa === 1 && <SecaoSe condicoes={def.condicoes} aoMudar={(condicoes) => setDef((d) => ({ ...d, condicoes }))} opcoes={opcoes} />}
        {etapa === 2 && <SecaoEntao passos={def.passos} aoMudar={(passos) => setDef((d) => ({ ...d, passos }))} opcoes={opcoes} tipoDoGatilho={def.gatilho?.tipo ?? null} problemas={problemas} />}
        {etapa === 3 && (
          <div className="flex flex-col gap-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Campo id="a-nome" rotulo="Nome da automação" erro={problemas.find((p) => p.caminho === "nome")?.mensagem}>
                <input id="a-nome" type="text" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={LIMITES.nomeMax} placeholder="Proposta: ligar no dia seguinte" className={CAMPO} />
              </Campo>
              <Campo id="a-descricao" rotulo="Descrição (opcional)">
                <textarea id="a-descricao" value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={LIMITES.descricaoMax} rows={2} className={AREA} />
              </Campo>
            </div>

            <details className="respiro-cartao rounded-cartao border">
              <summary className="min-h-11 cursor-pointer content-center text-sm font-medium">Opções avançadas</summary>
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Campo id="o-intervalo" rotulo="Intervalo mínimo por lead (min)" ajuda="Não roda de novo para o mesmo lead antes disso.">
                  <input id="o-intervalo" type="number" min={0} max={LIMITES.intervaloMinimoMax} value={def.opcoes.intervalo_minimo_min} onChange={(e) => setDef((d) => ({ ...d, opcoes: { ...d.opcoes, intervalo_minimo_min: Math.max(0, Math.floor(Number(e.target.value) || 0)) } }))} className={CAMPO} />
                </Campo>
                <Campo id="o-limite" rotulo="Limite por hora" ajuda="Passou disso, a automação pausa sozinha.">
                  <input id="o-limite" type="number" min={1} max={LIMITES.limitePorHoraMax} value={def.opcoes.limite_por_hora} onChange={(e) => setDef((d) => ({ ...d, opcoes: { ...d.opcoes, limite_por_hora: Math.max(1, Math.floor(Number(e.target.value) || 1)) } }))} className={CAMPO} />
                </Campo>
                <Campo id="o-ja" rotulo="Se o lead já estiver no meio">
                  <select id="o-ja" value={def.opcoes.se_ja_estiver} onChange={(e) => setDef((d) => ({ ...d, opcoes: { ...d.opcoes, se_ja_estiver: e.target.value === "recomecar" ? "recomecar" : "ignorar" } }))} className={CAMPO}>
                    <option value="ignorar">Deixar terminar (ignorar o novo)</option>
                    <option value="recomecar">Recomeçar do primeiro passo</option>
                  </select>
                </Campo>
              </div>
            </details>

            {erros.length > 0 ? (
              <div role="alert" className="respiro-cartao-compacto rounded-cartao border border-erro/30 bg-erro/10 text-sm">
                <p className="font-medium">Antes de ligar:</p>
                <ul className="mt-1 list-disc pl-5">
                  {erros.map((p) => (
                    <li key={`${p.caminho}-${p.mensagem}`}>
                      <button type="button" className="underline underline-offset-4" onClick={() => setEtapa(DA_ETAPA(p.caminho))}>
                        {p.mensagem}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className={AJUDA}>Tudo certo para ligar. No modo simulação, o histórico mostra o que ela faria sem fazer nada de verdade.</p>
            )}

            {def.gatilho && <TestarComUmLead definicao={def} automacaoId={inicial.id} nome={nome} />}
          </div>
        )}
      </section>

      <footer className="flex flex-wrap items-center gap-2 border-t pt-4">
        {etapa > 0 && (
          <Button type="button" variant="ghost" onClick={anterior}>
            <ArrowLeft aria-hidden /> Voltar
          </Button>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          {etapa < ETAPAS.length - 1 ? (
            <>
              {etapa === 1 && def.condicoes.items.length === 0 && (
                <Button type="button" variant="ghost" onClick={proxima}>
                  Pular
                </Button>
              )}
              <Button type="button" onClick={proxima} disabled={etapa === 0 && !def.gatilho}>
                Continuar <ArrowRight aria-hidden />
              </Button>
            </>
          ) : (
            <>
              {inicial.id ? (
                <Button type="button" variant={ativa ? "default" : "outline"} onClick={() => salvar(null)} disabled={salvando}>
                  {salvando ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />} Salvar
                </Button>
              ) : (
                <Button type="button" variant="outline" onClick={() => salvar("rascunho")} disabled={salvando}>
                  {salvando ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />} Salvar rascunho
                </Button>
              )}
              {!ativa && (
                <Button type="button" onClick={() => salvar("ativa")} disabled={salvando || erros.length > 0}>
                  {salvando ? <Loader2 className="animate-spin" aria-hidden /> : <Power aria-hidden />} Salvar e ligar
                </Button>
              )}
            </>
          )}
        </div>
      </footer>
    </div>
  );
}
