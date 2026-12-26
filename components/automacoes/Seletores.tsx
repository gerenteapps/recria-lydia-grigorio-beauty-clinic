"use client";

import type { AlvoDeEtapa, Destinatario, SeFalhar, UnidadeDeTempo } from "@/lib/automacoes/tipos";
import type { OpcoesDoEditor } from "@/modulos/automacoes/tipos";
import { AJUDA, CAMPO, ROTULO } from "./campos";

// Seletores nativos que o editor repete: coluna (agrupada por funil), pessoa, tempo e
// "se este passo falhar". Nativos de propósito: no celular abrem o seletor do sistema.

export function Campo({ id, rotulo, ajuda, erro, children }: { id: string; rotulo: string; ajuda?: string; erro?: string | null; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className={ROTULO}>
        {rotulo}
      </label>
      {children}
      {ajuda && <p className={AJUDA}>{ajuda}</p>}
      {erro && (
        <p role="alert" className="text-pequeno text-erro">
          {erro}
        </p>
      )}
    </div>
  );
}

/** Valor do select de coluna: "" = qualquer, "id:<uuid>" = a coluna, "nome:<texto>" = pelo nome em qualquer funil. */
export function valorDoAlvo(a: AlvoDeEtapa): string {
  if (a.tipo === "etapas") return a.ids[0] ? `id:${a.ids[0]}` : "";
  if (a.tipo === "nome") return `nome:${a.nome}`;
  return "";
}

export function alvoDoValor(v: string): AlvoDeEtapa {
  if (v.startsWith("id:")) return { tipo: "etapas", ids: [v.slice(3)] };
  if (v.startsWith("nome:")) return { tipo: "nome", nome: v.slice(5) };
  return { tipo: "qualquer" };
}

/** O funil de uma coluna (para mover_lead gravar funil_id junto). */
export function funilDaEtapa(opcoes: OpcoesDoEditor, etapaId: string): string | null {
  return opcoes.funis.find((f) => f.etapas.some((e) => e.id === etapaId))?.id ?? null;
}

/**
 * Select de coluna agrupado por funil. `valor` e `aoMudar` usam o formato de valorDoAlvo:
 * "" (vazio), "id:<uuid>" ou "nome:<texto>" (só aparece quando já veio assim de um modelo).
 */
export function SeletorDeColuna({
  id,
  valor,
  aoMudar,
  opcoes,
  funilId = null,
  vazio,
  invalido,
}: {
  id: string;
  valor: string;
  aoMudar: (valor: string) => void;
  opcoes: OpcoesDoEditor;
  funilId?: string | null;
  vazio: string;
  invalido?: boolean;
}) {
  const funis = funilId ? opcoes.funis.filter((f) => f.id === funilId) : opcoes.funis;
  const nome = valor.startsWith("nome:") ? valor.slice(5) : null;
  return (
    <select id={id} value={valor} aria-invalid={invalido || undefined} onChange={(e) => aoMudar(e.target.value)} className={CAMPO}>
      <option value="">{vazio}</option>
      {nome && <option value={valor}>Coluna chamada “{nome}” (qualquer funil)</option>}
      {funis.map((f) => (
        <optgroup key={f.id} label={f.nome}>
          {f.etapas.map((e) => (
            <option key={e.id} value={`id:${e.id}`}>
              {e.nome}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

type QualquerDestinatario = Destinatario | { tipo: "ninguem" };

function valorDoDestinatario(d: QualquerDestinatario): string {
  return d.tipo === "usuario" ? `usuario:${d.id}` : d.tipo;
}

function destinatarioDoValor(v: string): QualquerDestinatario {
  if (v.startsWith("usuario:")) return { tipo: "usuario", id: v.slice(8) };
  if (v === "dono" || v === "ninguem") return { tipo: v };
  return { tipo: "responsavel_do_lead" };
}

export function SeletorDeDestinatario<T extends QualquerDestinatario>({
  id,
  valor,
  aoMudar,
  opcoes,
  semResponsavel = false,
  comNinguem = false,
}: {
  id: string;
  valor: T;
  aoMudar: (d: T) => void;
  opcoes: OpcoesDoEditor;
  /** trocar_responsavel não oferece "o responsável do lead". */
  semResponsavel?: boolean;
  comNinguem?: boolean;
}) {
  return (
    <select id={id} value={valorDoDestinatario(valor)} onChange={(e) => aoMudar(destinatarioDoValor(e.target.value) as T)} className={CAMPO}>
      {!semResponsavel && <option value="responsavel_do_lead">O responsável do lead</option>}
      <option value="dono">Quem criou a automação</option>
      {comNinguem && <option value="ninguem">Ninguém (tirar o responsável)</option>}
      <optgroup label="Uma pessoa">
        {opcoes.usuarios
          .filter((u) => u.ativo || (valor.tipo === "usuario" && valor.id === u.id))
          .map((u) => (
            <option key={u.id} value={`usuario:${u.id}`}>
              {u.nome}
              {u.ativo ? "" : " (inativa)"}
            </option>
          ))}
      </optgroup>
    </select>
  );
}

export function SeletorDeTempo({
  id,
  quantidade,
  unidade,
  aoMudar,
  unidades = ["minutos", "horas", "dias"],
  min = 1,
}: {
  id: string;
  quantidade: number;
  unidade: UnidadeDeTempo | "horas" | "dias";
  aoMudar: (quantidade: number, unidade: UnidadeDeTempo) => void;
  unidades?: UnidadeDeTempo[];
  min?: number;
}) {
  return (
    <div className="flex gap-2">
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        step={1}
        value={Number.isFinite(quantidade) ? quantidade : ""}
        onChange={(e) => aoMudar(Math.max(0, Math.floor(Number(e.target.value) || 0)), unidade as UnidadeDeTempo)}
        className={`${CAMPO} w-24`}
      />
      <select aria-label="Unidade" value={unidade} onChange={(e) => aoMudar(quantidade, e.target.value as UnidadeDeTempo)} className={CAMPO}>
        {unidades.map((u) => (
          <option key={u} value={u}>
            {u}
          </option>
        ))}
      </select>
    </div>
  );
}

export function SeletorSeFalhar({ id, valor, aoMudar }: { id: string; valor: SeFalhar; aoMudar: (v: SeFalhar) => void }) {
  return (
    <Campo id={id} rotulo="Se este passo falhar">
      <select id={id} value={valor} onChange={(e) => aoMudar(e.target.value as SeFalhar)} className={CAMPO}>
        <option value="parar">Parar a automação</option>
        <option value="continuar">Seguir para o próximo passo</option>
      </select>
    </Campo>
  );
}
