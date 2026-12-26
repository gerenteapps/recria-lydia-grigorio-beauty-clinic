"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { definirPermissao } from "@/app/(app)/admin/acoes";

export interface PermissaoDaMatriz {
  permissao: string;
  rotulo: string;
  padraoDoMembro: boolean;
  concedida: boolean;
}

export interface GrupoDePermissoes {
  modulo: string;
  nome: string;
  permissoes: PermissaoDaMatriz[];
}

// As permissões de um membro, módulo a módulo: uma chave por ação. O selo diz se é o padrão do
// papel, se foi liberada a mais ou retirada. A mudança vale na próxima página que a pessoa abrir.
export function MatrizDePermissoes({ usuarioId, nome, grupos }: { usuarioId: string; nome: string; grupos: GrupoDePermissoes[] }) {
  const [pendente, iniciar] = useTransition();
  const [valores, setValores] = useState<Record<string, boolean>>(() => Object.fromEntries(grupos.flatMap((g) => g.permissoes.map((p) => [p.permissao, p.concedida]))));

  function mudar(p: PermissaoDaMatriz, concedida: boolean) {
    const anterior = valores[p.permissao] ?? p.concedida;
    setValores((v) => ({ ...v, [p.permissao]: concedida }));
    iniciar(async () => {
      const r = await definirPermissao(usuarioId, p.permissao, concedida);
      if (r.ok) toast.success(r.mensagem ?? "Permissão salva.");
      else {
        toast.error(r.erro);
        setValores((v) => ({ ...v, [p.permissao]: anterior }));
      }
    });
  }

  return (
    <section aria-labelledby="titulo-matriz" className="respiro-cartao rounded-cartao border border-borda bg-superficie shadow-cartao" aria-busy={pendente || undefined}>
      <h2 id="titulo-matriz" className="text-[15px] font-medium text-texto">
        Permissões de {nome}
      </h2>
      <p className="mt-1 text-sm text-texto-secundario">Membro. O que ficar diferente do padrão aparece marcado; a mudança vale na próxima página que a pessoa abrir.</p>
      {grupos.length === 0 ? (
        <p className="mt-4 text-sm text-texto-secundario">Nenhum módulo ligado neste sistema.</p>
      ) : (
        <div className="mt-4 space-y-5">
          {grupos.map((g) => (
            <fieldset key={g.modulo} className="min-w-0">
              <legend className="mb-1 text-[11px] font-medium tracking-[0.1em] text-texto-secundario uppercase">{g.nome}</legend>
              <ul className="divide-y divide-borda">
                {g.permissoes.map((p) => {
                  const ligada = valores[p.permissao] ?? p.concedida;
                  const id = `permissao-${p.permissao.replace(/\./g, "-")}`;
                  const situacao = ligada === p.padraoDoMembro ? "padrão" : ligada ? "liberada" : "retirada";
                  return (
                    <li key={p.permissao} className="flex min-h-12 items-center justify-between gap-3 py-2">
                      <Label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer flex-wrap items-center gap-2 text-sm font-normal text-texto">
                        {p.rotulo}
                        <Badge variant={situacao === "padrão" ? "outline" : situacao === "liberada" ? "sucesso" : "aviso"} className={situacao === "padrão" ? "text-texto-secundario" : undefined}>
                          {situacao}
                        </Badge>
                      </Label>
                      <Switch id={id} checked={ligada} disabled={pendente} onCheckedChange={(valor) => mudar(p, valor)} data-testid={id} />
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          ))}
        </div>
      )}
    </section>
  );
}
