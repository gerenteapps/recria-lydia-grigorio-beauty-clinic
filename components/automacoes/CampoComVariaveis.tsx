"use client";

import { useRef } from "react";
import { exemplosDasVariaveis, renderizar, variaveisDesconhecidas, variaveisDoGatilho } from "@/lib/automacoes/renderizar";
import type { TipoDeGatilho } from "@/lib/automacoes/tipos";
import { AJUDA, AREA, CAMPO, ROTULO } from "./campos";

// Campo de texto com as {{variáveis}} do gatilho: o seletor "Inserir variável" põe a chave
// onde está o cursor e "Como fica" mostra o texto com valores de exemplo.
export function CampoComVariaveis({
  id,
  rotulo,
  valor,
  aoMudar,
  tipoDoGatilho,
  multilinha = false,
  maxLength,
  placeholder,
  erro,
}: {
  id: string;
  rotulo: string;
  valor: string;
  aoMudar: (v: string) => void;
  tipoDoGatilho: TipoDeGatilho | null;
  multilinha?: boolean;
  maxLength: number;
  placeholder?: string;
  erro?: string | null;
}) {
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const variaveis = variaveisDoGatilho(tipoDoGatilho);
  const grupos = [...new Set(variaveis.map((v) => v.grupo))];
  const previa = valor.includes("{{") ? renderizar(valor, exemplosDasVariaveis(tipoDoGatilho)) : null;
  const desconhecidas = variaveisDesconhecidas(valor, tipoDoGatilho);

  function inserir(chave: string) {
    if (!chave) return;
    const el = ref.current;
    const marca = `{{${chave}}}`;
    const ini = el?.selectionStart ?? valor.length;
    const fim = el?.selectionEnd ?? valor.length;
    const novo = `${valor.slice(0, ini)}${marca}${valor.slice(fim)}`.slice(0, maxLength);
    aoMudar(novo);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(ini + marca.length, ini + marca.length);
    });
  }

  const comum = {
    id,
    value: valor,
    maxLength,
    placeholder,
    "aria-invalid": erro ? true : undefined,
    "aria-describedby": erro ? `${id}-erro` : undefined,
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <label htmlFor={id} className={ROTULO}>
          {rotulo}
        </label>
        <select aria-label={`Inserir variável em ${rotulo}`} value="" onChange={(e) => inserir(e.target.value)} className={`${CAMPO} h-9 w-auto max-w-full text-sm`}>
          <option value="">Inserir variável…</option>
          {grupos.map((g) => (
            <optgroup key={g} label={g}>
              {variaveis
                .filter((v) => v.grupo === g)
                .map((v) => (
                  <option key={v.chave} value={v.chave}>
                    {v.rotulo}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </div>
      {multilinha ? <textarea ref={ref} rows={3} className={AREA} onChange={(e) => aoMudar(e.target.value)} {...comum} /> : <input ref={ref} type="text" className={CAMPO} onChange={(e) => aoMudar(e.target.value)} {...comum} />}
      {erro && (
        <p id={`${id}-erro`} role="alert" className="text-pequeno text-erro">
          {erro}
        </p>
      )}
      {desconhecidas.length > 0 && <p className="text-pequeno text-aviso">Variável desconhecida: {desconhecidas.map((v) => `{{${v}}}`).join(", ")} (sai como está escrita).</p>}
      {previa && (
        <p className={AJUDA}>
          <span className="font-medium">Como fica: </span>
          {previa}
        </p>
      )}
    </div>
  );
}
