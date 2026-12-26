"use client";

import { useState } from "react";
import { CalendarCheck, Clock, ArrowRightLeft, UserPlus, UserRound } from "lucide-react";
import { ROTULO_DO_EVENTO_DE_AGENDAMENTO, ROTULO_DO_GATILHO, TIPOS_DE_GATILHO } from "@/lib/automacoes/definicao";
import type { EventoDeAgendamento, Gatilho, GatilhoDoTipo, Problema, TipoDeGatilho } from "@/lib/automacoes/tipos";
import type { OpcoesDoEditor } from "@/modulos/automacoes/tipos";
import { cn } from "@/lib/utils";
import { AJUDA, CAIXA, CAMPO, ROTULO } from "./campos";
import { alvoDoValor, Campo, SeletorDeColuna, SeletorDeTempo, valorDoAlvo } from "./Seletores";

// Etapa 1 do editor: o que dispara (5 gatilhos) e os detalhes de cada um.

const ICONE: Record<TipoDeGatilho, React.ComponentType<{ className?: string }>> = {
  lead_criado: UserPlus,
  lead_mudou_coluna: ArrowRightLeft,
  responsavel_mudou: UserRound,
  agendamento: CalendarCheck,
  parado_na_coluna: Clock,
};

const DESCRICAO: Record<TipoDeGatilho, string> = {
  lead_criado: "Quando um lead chega no CRM.",
  lead_mudou_coluna: "Quando um lead entra ou sai de uma coluna do funil.",
  responsavel_mudou: "Quando o lead passa para outra pessoa.",
  agendamento: "Quando um compromisso é marcado, realizado, faltado ou cancelado.",
  parado_na_coluna: "Quando um lead fica tempo demais na mesma coluna.",
};

export function gatilhoPadrao(tipo: TipoDeGatilho): Gatilho {
  switch (tipo) {
    case "lead_criado":
      return { tipo, funis: [], origens: [] };
    case "lead_mudou_coluna":
      return { tipo, funil_id: null, de: { tipo: "qualquer" }, para: { tipo: "qualquer" } };
    case "responsavel_mudou":
      return { tipo, para_usuarios: [] };
    case "agendamento":
      return { tipo, eventos: ["marcado"] };
    case "parado_na_coluna":
      return { tipo, funil_id: null, etapas: [], quantidade: 3, unidade: "dias" };
  }
}

function erroEm(problemas: Problema[], caminho: string): string | null {
  return problemas.find((p) => p.nivel === "erro" && p.caminho === caminho)?.mensagem ?? null;
}

function alternar<T>(lista: T[], item: T, ligado: boolean): T[] {
  return ligado ? [...new Set([...lista, item])] : lista.filter((x) => x !== item);
}

export function SecaoQuando({ gatilho, aoMudar, opcoes, problemas }: { gatilho: Gatilho | null; aoMudar: (g: Gatilho) => void; opcoes: OpcoesDoEditor; problemas: Problema[] }) {
  return (
    <div className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">O que dispara a automação?</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {TIPOS_DE_GATILHO.map((tipo) => {
            const Icone = ICONE[tipo];
            const marcado = gatilho?.tipo === tipo;
            return (
              <label
                key={tipo}
                className={cn(
                  "flex min-h-11 cursor-pointer items-start gap-3 rounded-dentro border p-3 transition-colors duration-(--dur-1) has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/40",
                  marcado ? "border-primario bg-primario/10" : "hover:bg-superficie-2",
                )}
              >
                <input type="radio" name="gatilho" value={tipo} checked={marcado} onChange={() => aoMudar(gatilhoPadrao(tipo))} className="sr-only" />
                <span className={cn("grid size-9 shrink-0 place-items-center rounded-tile", marcado ? "bg-primario text-sobre-primario" : "bg-muted text-muted-foreground")}>
                  <Icone className="size-4" />
                </span>
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium">{ROTULO_DO_GATILHO[tipo]}</span>
                  <span className={AJUDA}>{DESCRICAO[tipo]}</span>
                </span>
              </label>
            );
          })}
        </div>
        {erroEm(problemas, "gatilho") && (
          <p role="alert" className="text-pequeno text-erro">
            {erroEm(problemas, "gatilho")}
          </p>
        )}
      </fieldset>

      {gatilho && <DetalhesDoGatilho gatilho={gatilho} aoMudar={aoMudar} opcoes={opcoes} problemas={problemas} />}
    </div>
  );
}

function DetalhesDoGatilho({ gatilho, aoMudar, opcoes, problemas }: { gatilho: Gatilho; aoMudar: (g: Gatilho) => void; opcoes: OpcoesDoEditor; problemas: Problema[] }) {
  switch (gatilho.tipo) {
    case "lead_criado":
      return <DetalhesLeadCriado g={gatilho} aoMudar={aoMudar} opcoes={opcoes} />;
    case "lead_mudou_coluna":
      return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Campo id="g-de" rotulo="Saiu de" erro={erroEm(problemas, "gatilho.de")}>
            <SeletorDeColuna id="g-de" valor={valorDoAlvo(gatilho.de)} aoMudar={(v) => aoMudar({ ...gatilho, de: alvoDoValor(v) })} opcoes={opcoes} vazio="Qualquer coluna" />
          </Campo>
          <Campo id="g-para" rotulo="Entrou em" erro={erroEm(problemas, "gatilho.para")}>
            <SeletorDeColuna id="g-para" valor={valorDoAlvo(gatilho.para)} aoMudar={(v) => aoMudar({ ...gatilho, para: alvoDoValor(v) })} opcoes={opcoes} vazio="Qualquer coluna" />
          </Campo>
          {problemas.some((p) => p.caminho === "gatilho" && p.nivel === "aviso") && <p className={`${AJUDA} sm:col-span-2`}>Vai disparar em toda mudança de coluna.</p>}
        </div>
      );
    case "responsavel_mudou":
      return (
        <Campo id="g-resp" rotulo="Passou para">
          <select id="g-resp" value={gatilho.para_usuarios[0] ?? ""} onChange={(e) => aoMudar({ ...gatilho, para_usuarios: e.target.value ? [e.target.value] : [] })} className={CAMPO}>
            <option value="">Qualquer pessoa</option>
            {opcoes.usuarios
              .filter((u) => u.ativo)
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nome}
                </option>
              ))}
          </select>
        </Campo>
      );
    case "agendamento":
      return (
        <fieldset className="flex flex-col gap-2">
          <legend className={`${ROTULO} mb-2`}>Quando o compromisso for</legend>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(ROTULO_DO_EVENTO_DE_AGENDAMENTO) as EventoDeAgendamento[]).map((ev) => (
              <label key={ev} className="flex min-h-11 items-center gap-2 rounded-chip border px-3 text-sm has-[:checked]:border-primario has-[:checked]:bg-primario/10">
                <input type="checkbox" className={CAIXA} checked={gatilho.eventos.includes(ev)} onChange={(e) => aoMudar({ ...gatilho, eventos: alternar(gatilho.eventos, ev, e.target.checked) })} />
                {ROTULO_DO_EVENTO_DE_AGENDAMENTO[ev]}
              </label>
            ))}
          </div>
          {erroEm(problemas, "gatilho.eventos") && (
            <p role="alert" className="text-pequeno text-erro">
              {erroEm(problemas, "gatilho.eventos")}
            </p>
          )}
        </fieldset>
      );
    case "parado_na_coluna":
      return <DetalhesParado g={gatilho} aoMudar={aoMudar} opcoes={opcoes} problemas={problemas} />;
  }
}

function DetalhesLeadCriado({ g, aoMudar, opcoes }: { g: GatilhoDoTipo<"lead_criado">; aoMudar: (g: Gatilho) => void; opcoes: OpcoesDoEditor }) {
  const [texto, setTexto] = useState(g.origens.join(", "));
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Campo id="g-funil" rotulo="No funil">
        <select id="g-funil" value={g.funis[0] ?? ""} onChange={(e) => aoMudar({ ...g, funis: e.target.value ? [e.target.value] : [] })} className={CAMPO}>
          <option value="">Qualquer funil</option>
          {opcoes.funis.map((f) => (
            <option key={f.id} value={f.id}>
              {f.nome}
            </option>
          ))}
        </select>
      </Campo>
      <Campo id="g-origens" rotulo="Vindo da origem" ajuda="Vazio = qualquer origem. Separe várias por vírgula.">
        <input
          id="g-origens"
          type="text"
          list="g-origens-lista"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            aoMudar({ ...g, origens: [...new Set(e.target.value.split(",").map((o) => o.trim()).filter(Boolean))].slice(0, 50) });
          }}
          className={CAMPO}
          placeholder="Site, Indicação"
        />
        <datalist id="g-origens-lista">
          {opcoes.origens.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
      </Campo>
    </div>
  );
}

function DetalhesParado({ g, aoMudar, opcoes, problemas }: { g: GatilhoDoTipo<"parado_na_coluna">; aoMudar: (g: Gatilho) => void; opcoes: OpcoesDoEditor; problemas: Problema[] }) {
  return (
    <div className="flex flex-col gap-4">
      <Campo id="g-tempo" rotulo="Parado há pelo menos" erro={erroEm(problemas, "gatilho.quantidade")}>
        <SeletorDeTempo id="g-tempo" quantidade={g.quantidade} unidade={g.unidade} unidades={["horas", "dias"]} aoMudar={(quantidade, unidade) => aoMudar({ ...g, quantidade, unidade: unidade === "horas" ? "horas" : "dias" })} />
      </Campo>
      <fieldset className="flex flex-col gap-2">
        <legend className={`${ROTULO} mb-2`}>Nas colunas</legend>
        {opcoes.funis.map((f) => (
          <div key={f.id} className="flex flex-col gap-1">
            {opcoes.funis.length > 1 && <p className="rotulo text-muted-foreground">{f.nome}</p>}
            <div className="flex flex-wrap gap-2">
              {f.etapas
                .filter((e) => e.tipo === "normal")
                .map((e) => (
                  <label key={e.id} className="flex min-h-11 items-center gap-2 rounded-chip border px-3 text-sm has-[:checked]:border-primario has-[:checked]:bg-primario/10">
                    <input type="checkbox" className={CAIXA} checked={g.etapas.includes(e.id)} onChange={(ev) => aoMudar({ ...g, etapas: alternar(g.etapas, e.id, ev.target.checked) })} />
                    {e.nome}
                  </label>
                ))}
            </div>
          </div>
        ))}
        {erroEm(problemas, "gatilho.etapas") && (
          <p role="alert" className="text-pequeno text-erro">
            {erroEm(problemas, "gatilho.etapas")}
          </p>
        )}
      </fieldset>
    </div>
  );
}
