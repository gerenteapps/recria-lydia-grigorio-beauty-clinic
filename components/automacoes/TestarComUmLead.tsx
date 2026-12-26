"use client";

import { useEffect, useState, useTransition } from "react";
import { CircleCheck, CircleX, FlaskConical, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ResultadoDaSimulacao } from "@/lib/automacoes/simulacao";
import type { Definicao } from "@/lib/automacoes/tipos";
import { buscarLeadsParaTeste, simular } from "@/modulos/automacoes/acoes";
import type { LeadParaTeste } from "@/modulos/automacoes/tipos";
import { cn } from "@/lib/utils";
import { AJUDA, CAMPO } from "./campos";

// "Testar com um lead": escolhe um lead e mostra o que cada passo faria com ele agora
// (texto montado, para quem, quando, alertas). Só leitura: nada é gravado nem enviado.
export function TestarComUmLead({ definicao, automacaoId, nome }: { definicao: Definicao; automacaoId: string | null; nome: string }) {
  const [termo, setTermo] = useState("");
  const [leads, setLeads] = useState<LeadParaTeste[]>([]);
  const [escolhido, setEscolhido] = useState<LeadParaTeste | null>(null);
  const [resultado, setResultado] = useState<ResultadoDaSimulacao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [buscando, iniciarBusca] = useTransition();
  const [testando, iniciarTeste] = useTransition();

  useEffect(() => {
    const t = setTimeout(() => {
      iniciarBusca(async () => setLeads(await buscarLeadsParaTeste(termo)));
    }, 250);
    return () => clearTimeout(t);
  }, [termo]);

  function testar(lead: LeadParaTeste) {
    setEscolhido(lead);
    setErro(null);
    iniciarTeste(async () => {
      const r = await simular({ definicao, leadId: lead.id, automacaoId, nome });
      if (!r.ok) {
        setResultado(null);
        setErro(r.erro);
        return;
      }
      setResultado(r.dados);
    });
  }

  return (
    <section aria-labelledby="titulo-testar" className="respiro-cartao flex flex-col gap-3 rounded-cartao border">
      <div className="flex items-center gap-2">
        <FlaskConical className="size-4 text-muted-foreground" aria-hidden />
        <h3 id="titulo-testar" className="font-medium">
          Testar com um lead
        </h3>
      </div>
      <p className={AJUDA}>Veja o que esta automação faria com um lead de verdade. Nada é gravado nem enviado.</p>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input type="search" aria-label="Buscar lead para o teste" value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="Nome do lead" className={`${CAMPO} pl-9`} />
        {buscando && <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden />}
      </div>
      {leads.length > 0 && (
        <ul className="flex flex-col gap-1" aria-label="Leads para o teste">
          {leads.map((l) => (
            <li key={l.id}>
              <button
                type="button"
                onClick={() => testar(l)}
                className={cn("flex min-h-11 w-full items-center justify-between gap-2 rounded-controle px-3 text-left text-sm hover:bg-superficie-2 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40", escolhido?.id === l.id && "bg-primario/10")}
              >
                <span className="truncate">{l.nome}</span>
                {l.etapa && <span className="shrink-0 text-pequeno text-muted-foreground">{l.etapa}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {!buscando && leads.length === 0 && <p className={AJUDA}>Nenhum lead encontrado.</p>}

      <div aria-live="polite" className="flex flex-col gap-3">
        {testando && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Testando…
          </p>
        )}
        {erro && (
          <p role="alert" className="text-sm text-erro">
            {erro}
          </p>
        )}
        {resultado && !testando && <ResultadoDoTeste r={resultado} />}
      </div>
      {resultado && (
        <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => escolhido && testar(escolhido)}>
          Testar de novo
        </Button>
      )}
    </section>
  );
}

function Sinal({ ok }: { ok: boolean }) {
  return ok ? <CircleCheck className="size-4 shrink-0 text-sucesso" aria-label="sim" /> : <CircleX className="size-4 shrink-0 text-erro" aria-label="não" />;
}

function ResultadoDoTeste({ r }: { r: ResultadoDaSimulacao }) {
  return (
    <div className="flex flex-col gap-3 rounded-dentro bg-superficie-2 p-3 text-sm">
      <p className="font-medium">{r.cenario}</p>
      <p className="flex items-start gap-2">
        <Sinal ok={r.gatilho.bate} />
        <span>{r.gatilho.bate ? "O gatilho dispara para este lead." : (r.gatilho.motivo ?? "O gatilho não dispara.")}</span>
      </p>
      <p className="flex items-start gap-2">
        <Sinal ok={r.condicoes.ok} />
        <span>{r.condicoes.ok ? "Passa nas condições." : `Não passa: ${r.condicoes.falharam.join("; ")}.`}</span>
      </p>
      {r.passos.length > 0 && (
        <ol className="flex flex-col gap-2">
          {r.passos.map((p) => (
            <li key={p.indice} className="flex flex-col gap-1 rounded-[max(2px,calc(var(--raio-dentro)-13px))] border bg-card p-2">
              <p className="font-medium">
                {p.indice + 1}. {p.rotulo}
                {p.pulado && <span className="ml-2 text-pequeno text-aviso">seria pulado</span>}
              </p>
              {p.texto && <p>{p.texto}</p>}
              {p.previa && <pre className="font-mono text-pequeno whitespace-pre-wrap text-muted-foreground">{p.previa}</pre>}
              {p.erro && <p className="text-erro">{p.erro}</p>}
              {p.alertas.map((a) => (
                <p key={a} className="text-pequeno text-aviso">
                  {a}
                </p>
              ))}
            </li>
          ))}
        </ol>
      )}
      {r.problemas.length > 0 && <p className="text-pequeno text-aviso">Ainda falta: {r.problemas.join(" ")}</p>}
    </div>
  );
}
