"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { OPERADORES_DO_CAMPO, ROTULO_DO_CAMPO, ROTULO_DO_OPERADOR } from "@/lib/automacoes/condicoes";
import { LIMITES } from "@/lib/automacoes/definicao";
import type { CampoDaCondicao, Condicao, Condicoes } from "@/lib/automacoes/tipos";
import type { OpcoesDoEditor } from "@/modulos/automacoes/tipos";
import { AJUDA, CAMPO } from "./campos";

// Etapa 2 (opcional): condições sobre o lead. Vazio = vale para todo lead.

const STATUS_DO_LEAD = [
  { valor: "ativo", rotulo: "Ativo" },
  { valor: "ganho", rotulo: "Ganho" },
  { valor: "perdido", rotulo: "Perdido" },
  { valor: "arquivado", rotulo: "Arquivado" },
];

const precisaDeValor = (op: Condicao["op"]) => op !== "vazio" && op !== "preenchido";

export function SecaoSe({ condicoes, aoMudar, opcoes }: { condicoes: Condicoes; aoMudar: (c: Condicoes) => void; opcoes: OpcoesDoEditor }) {
  const mudarItem = (i: number, c: Condicao) => aoMudar({ ...condicoes, items: condicoes.items.map((x, j) => (j === i ? c : x)) });
  const tirar = (i: number) => aoMudar({ ...condicoes, items: condicoes.items.filter((_, j) => j !== i) });
  const adicionar = () => aoMudar({ ...condicoes, items: [...condicoes.items, { campo: "origem", op: "igual", valor: "" }] });

  return (
    <div className="flex flex-col gap-4">
      <p className={AJUDA}>Só roda para os leads que passarem nestas condições. Sem condições, vale para todo lead que disparar o gatilho.</p>

      {condicoes.items.length > 1 && (
        <label className="flex flex-wrap items-center gap-2 text-sm">
          O lead precisa cumprir
          <select aria-label="Como juntar as condições" value={condicoes.op} onChange={(e) => aoMudar({ ...condicoes, op: e.target.value === "or" ? "or" : "and" })} className={`${CAMPO} w-auto`}>
            <option value="and">todas as condições</option>
            <option value="or">pelo menos uma</option>
          </select>
        </label>
      )}

      <ul className="flex flex-col gap-3">
        {condicoes.items.map((c, i) => (
          <li key={i} className="respiro-cartao-compacto flex flex-col gap-2 rounded-cartao border sm:flex-row sm:items-center">
            <select
              aria-label={`Campo da condição ${i + 1}`}
              value={c.campo}
              onChange={(e) => {
                const campo = e.target.value as CampoDaCondicao;
                mudarItem(i, { campo, op: OPERADORES_DO_CAMPO[campo][0]!, valor: "" });
              }}
              className={`${CAMPO} sm:w-44`}
            >
              {(Object.keys(ROTULO_DO_CAMPO) as CampoDaCondicao[]).map((k) => (
                <option key={k} value={k}>
                  {ROTULO_DO_CAMPO[k]}
                </option>
              ))}
            </select>
            <select aria-label={`Comparação da condição ${i + 1}`} value={c.op} onChange={(e) => mudarItem(i, { ...c, op: e.target.value as Condicao["op"] })} className={`${CAMPO} sm:w-40`}>
              {OPERADORES_DO_CAMPO[c.campo].map((op) => (
                <option key={op} value={op}>
                  {ROTULO_DO_OPERADOR[op]}
                </option>
              ))}
            </select>
            {precisaDeValor(c.op) && <ValorDaCondicao i={i} c={c} aoMudar={(valor) => mudarItem(i, { ...c, valor })} opcoes={opcoes} />}
            <Button type="button" variant="ghost" size="icon" onClick={() => tirar(i)} aria-label={`Tirar a condição ${i + 1}`} className="self-end sm:self-auto">
              <Trash2 aria-hidden />
            </Button>
          </li>
        ))}
      </ul>

      {condicoes.items.length < LIMITES.itensDasCondicoes && (
        <Button type="button" variant="outline" onClick={adicionar} className="self-start">
          <Plus aria-hidden /> Adicionar condição
        </Button>
      )}
    </div>
  );
}

function ValorDaCondicao({ i, c, aoMudar, opcoes }: { i: number; c: Condicao; aoMudar: (v: string | number) => void; opcoes: OpcoesDoEditor }) {
  const rotulo = `Valor da condição ${i + 1}`;
  const valor = String(c.valor ?? "");
  if (c.campo === "responsavel_id") {
    return (
      <select aria-label={rotulo} value={valor} onChange={(e) => aoMudar(e.target.value)} className={CAMPO}>
        <option value="">Escolha a pessoa</option>
        {opcoes.usuarios.map((u) => (
          <option key={u.id} value={u.id}>
            {u.nome}
          </option>
        ))}
      </select>
    );
  }
  if (c.campo === "funil_id") {
    return (
      <select aria-label={rotulo} value={valor} onChange={(e) => aoMudar(e.target.value)} className={CAMPO}>
        <option value="">Escolha o funil</option>
        {opcoes.funis.map((f) => (
          <option key={f.id} value={f.id}>
            {f.nome}
          </option>
        ))}
      </select>
    );
  }
  if (c.campo === "status") {
    return (
      <select aria-label={rotulo} value={valor} onChange={(e) => aoMudar(e.target.value)} className={CAMPO}>
        <option value="">Escolha o status</option>
        {STATUS_DO_LEAD.map((s) => (
          <option key={s.valor} value={s.valor}>
            {s.rotulo}
          </option>
        ))}
      </select>
    );
  }
  if (c.campo === "valor_estimado_centavos") {
    return <input aria-label={`${rotulo} (em reais)`} type="text" inputMode="decimal" value={valor} onChange={(e) => aoMudar(e.target.value)} placeholder="1500,00" className={CAMPO} maxLength={20} />;
  }
  return (
    <>
      <input aria-label={rotulo} type="text" list={c.campo === "origem" ? `origens-${i}` : undefined} value={valor} onChange={(e) => aoMudar(e.target.value)} className={CAMPO} maxLength={200} />
      {c.campo === "origem" && (
        <datalist id={`origens-${i}`}>
          {opcoes.origens.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
      )}
    </>
  );
}
