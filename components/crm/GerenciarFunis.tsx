"use client";

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Loader2, Plus, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apagarEtapa, apagarFunil, criarEtapa, criarFunil, definirFunilPadrao, editarEtapa, editarFunil, moverEtapa, type Resultado } from "@/modulos/crm/acoes";
import type { Etapa, Funil } from "@/modulos/crm/dal";
import { cn } from "@/lib/utils";
import { CLASSE_CAMPO } from "./campos";
import { ConfirmarAcao } from "./ConfirmarAcao";

type EtapaComLeads = Etapa & { leads: number };
type FunilComEtapas = Funil & { etapas: EtapaComLeads[] };

const TIPOS = [
  { valor: "normal", rotulo: "Em andamento" },
  { valor: "ganho", rotulo: "Ganho (fecha)" },
  { valor: "perdido", rotulo: "Perdido (fecha)" },
];

function useAcao() {
  const [pendente, iniciar] = useTransition();
  const rodar = (fazer: () => Promise<Resultado>, depois?: () => void) =>
    iniciar(async () => {
      const r = await fazer();
      if (r.ok) {
        if (r.mensagem) toast.success(r.mensagem);
        depois?.();
      } else toast.error(r.erro);
    });
  return { pendente, rodar };
}

// Administração dos funis (admin). Cada mudança é uma Server Action; a página recarrega pelo
// revalidatePath. Etapa com leads não se apaga (o banco recusa e a tela explica antes).
export function GerenciarFunis({ funis }: { funis: FunilComEtapas[] }) {
  const { pendente, rodar } = useAcao();
  const [nomeNovo, setNomeNovo] = useState("");
  return (
    <div className="space-y-6">
      {funis.map((funil) => (
        <CartaoDoFunil key={funil.id} funil={funil} />
      ))}

      <form
        action={(dados) => rodar(() => criarFunil(dados), () => setNomeNovo(""))}
        className="respiro-cartao flex flex-col gap-2 rounded-cartao border border-dashed sm:flex-row sm:items-end"
      >
        <div className="flex-1 space-y-1.5">
          <label htmlFor="novo-funil" className="text-sm font-medium">
            Novo funil
          </label>
          <Input id="novo-funil" name="nome" value={nomeNovo} onChange={(e) => setNomeNovo(e.target.value)} required maxLength={60} placeholder="Pós-venda, Parcerias…" className="h-11" />
        </div>
        <Button type="submit" className="h-11 px-4" disabled={pendente || !nomeNovo.trim()}>
          {pendente ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
          Criar funil
        </Button>
      </form>
    </div>
  );
}

function CartaoDoFunil({ funil }: { funil: FunilComEtapas }) {
  const { pendente, rodar } = useAcao();
  const totalDeLeads = funil.etapas.reduce((s, e) => s + e.leads, 0);
  return (
    <section aria-labelledby={`funil-${funil.id}`} className="respiro-cartao rounded-cartao border bg-card" aria-busy={pendente || undefined}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <form action={(dados) => rodar(() => editarFunil(funil.id, dados))} className="flex flex-1 items-end gap-2">
          <div className="flex-1 space-y-1.5">
            <label id={`funil-${funil.id}`} htmlFor={`nome-funil-${funil.id}`} className="flex items-center gap-2 text-sm font-medium">
              Funil
              {funil.padrao && (
                <span className="inline-flex items-center gap-1 rounded-selo bg-primary/15 px-2 py-0.5 text-xs text-primary-texto">
                  <Star className="size-3" aria-hidden /> padrão
                </span>
              )}
            </label>
            <Input id={`nome-funil-${funil.id}`} name="nome" defaultValue={funil.nome} key={funil.nome} required maxLength={60} className="h-11" />
          </div>
          <Button type="submit" variant="outline" className="h-11 px-4" disabled={pendente}>
            Renomear
          </Button>
        </form>
        <div className="flex gap-2">
          {!funil.padrao && (
            <Button type="button" variant="outline" className="h-11 px-4" disabled={pendente} onClick={() => rodar(() => definirFunilPadrao(funil.id))}>
              <Star aria-hidden /> Tornar padrão
            </Button>
          )}
          {!funil.padrao && (
            <ConfirmarAcao
              rotulo={`Apagar o funil ${funil.nome}`}
              titulo={`Apagar o funil ${funil.nome}?`}
              texto={totalDeLeads > 0 ? `Este funil tem ${totalDeLeads} lead(s). Mova-os para outro funil antes de apagar.` : "As etapas dele somem junto. Não dá para desfazer."}
              acao={() => apagarFunil(funil.id)}
              aoConcluir={() => toast.success("Funil apagado.")}
              className="size-11"
            >
              <Trash2 aria-hidden />
            </ConfirmarAcao>
          )}
        </div>
      </div>

      <h3 className="mt-5 mb-2 text-sm font-semibold">Etapas</h3>
      <ol className="space-y-2">
        {funil.etapas.map((etapa, i) => (
          <LinhaDaEtapa key={etapa.id} etapa={etapa} primeira={i === 0} ultima={i === funil.etapas.length - 1} />
        ))}
      </ol>

      <form action={(dados) => rodar(() => criarEtapa(funil.id, dados))} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_12rem_auto]">
        <label htmlFor={`nova-etapa-${funil.id}`} className="sr-only">
          Nome da nova etapa
        </label>
        <Input id={`nova-etapa-${funil.id}`} name="nome" required maxLength={60} placeholder="Nova etapa" className="h-11" />
        <select name="tipo" aria-label="Tipo da nova etapa" defaultValue="normal" className={CLASSE_CAMPO}>
          {TIPOS.map((t) => (
            <option key={t.valor} value={t.valor}>
              {t.rotulo}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline" className="h-11 px-4" disabled={pendente}>
          <Plus aria-hidden /> Adicionar
        </Button>
      </form>
    </section>
  );
}

function LinhaDaEtapa({ etapa, primeira, ultima }: { etapa: EtapaComLeads; primeira: boolean; ultima: boolean }) {
  const { pendente, rodar } = useAcao();
  return (
    <li className={cn("rounded-dentro border p-2", pendente && "opacity-70")}>
      <form action={(dados) => rodar(() => editarEtapa(etapa.id, dados))} className="grid grid-cols-1 gap-2 sm:grid-cols-[auto_1fr_12rem_auto_auto] sm:items-center">
        <div className="flex gap-1">
          <Button type="button" variant="ghost" size="icon" className="size-11" disabled={primeira || pendente} aria-label={`Subir ${etapa.nome}`} onClick={() => rodar(() => moverEtapa(etapa.id, -1))}>
            <ArrowUp aria-hidden />
          </Button>
          <Button type="button" variant="ghost" size="icon" className="size-11" disabled={ultima || pendente} aria-label={`Descer ${etapa.nome}`} onClick={() => rodar(() => moverEtapa(etapa.id, 1))}>
            <ArrowDown aria-hidden />
          </Button>
        </div>
        <Input name="nome" defaultValue={etapa.nome} key={`${etapa.nome}-${etapa.tipo}`} required maxLength={60} aria-label="Nome da etapa" className="h-11" />
        <select name="tipo" defaultValue={etapa.tipo} key={etapa.tipo} aria-label={`Tipo de ${etapa.nome}`} className={CLASSE_CAMPO}>
          {TIPOS.map((t) => (
            <option key={t.valor} value={t.valor}>
              {t.rotulo}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline" className="h-11 px-4" disabled={pendente}>
          Salvar
        </Button>
        <ConfirmarAcao
          rotulo={`Apagar a etapa ${etapa.nome}`}
          titulo={`Apagar a etapa ${etapa.nome}?`}
          texto={etapa.leads > 0 ? `Há ${etapa.leads} lead(s) nesta etapa. Mova-os para outra etapa antes de apagar.` : "Ela sai do quadro. Não dá para desfazer."}
          acao={() => apagarEtapa(etapa.id)}
          aoConcluir={() => toast.success("Etapa apagada.")}
          variante="ghost"
          className="size-11"
        >
          <Trash2 aria-hidden />
        </ConfirmarAcao>
      </form>
      {etapa.leads > 0 && <p className="px-2 pt-1 text-xs text-muted-foreground">{etapa.leads === 1 ? "1 lead nesta etapa" : `${etapa.leads} leads nesta etapa`}</p>}
    </li>
  );
}
