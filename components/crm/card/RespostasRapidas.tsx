"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { LETRAS_DA_RESPOSTA, MAXIMO_DE_RESPOSTAS, RESPOSTAS_PADRAO, normalizarRespostas } from "@/lib/crm/card";
import { salvarRespostasRapidas } from "@/modulos/crm/conversa";

// Os chips das respostas rápidas em cima da caixa de mensagem (como o Venttur): tocar põe o texto na
// caixa; o lápis (quem configura o WhatsApp) abre a edição: acrescentar, tirar, reordenar e voltar às
// padrão. Até 12 respostas de 40 letras, por empresa.
export function RespostasRapidas({ respostas, podeEditar, desabilitado, aoEscolher }: { respostas: string[]; podeEditar: boolean; desabilitado?: boolean; aoEscolher: (texto: string) => void }) {
  const [editando, setEditando] = useState(false);
  return (
    <div className="rolagem-sem-barra flex items-center gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Respostas rápidas" data-testid="respostas-rapidas">
      {respostas.map((r) => (
        <button
          key={r}
          type="button"
          disabled={desabilitado}
          onClick={() => aoEscolher(r)}
          className="foco-anel inline-flex h-11 shrink-0 items-center rounded-chip md:h-9 border border-borda bg-superficie px-3 text-sm text-texto transition-colors hover:border-borda-forte hover:bg-superficie-2 disabled:opacity-50"
        >
          {r}
        </button>
      ))}
      {podeEditar ? (
        <button
          type="button"
          onClick={() => setEditando(true)}
          aria-label="Editar as respostas rápidas"
          className="foco-anel inline-grid size-11 shrink-0 place-items-center rounded-chip md:size-9 border border-borda bg-superficie text-texto-secundario hover:text-texto"
        >
          <Pencil className="size-4" aria-hidden />
        </button>
      ) : null}
      {editando ? <EditarRespostas inicial={respostas} aoFechar={() => setEditando(false)} /> : null}
    </div>
  );
}

function EditarRespostas({ inicial, aoFechar }: { inicial: string[]; aoFechar: () => void }) {
  const router = useRouter();
  const [lista, setLista] = useState<string[]>(inicial);
  const [salvando, iniciar] = useTransition();
  const mover = (i: number, d: -1 | 1) =>
    setLista((l) => {
      const j = i + d;
      if (j < 0 || j >= l.length) return l;
      const nova = [...l];
      [nova[i], nova[j]] = [nova[j]!, nova[i]!];
      return nova;
    });
  function salvar(textos: string[]) {
    iniciar(async () => {
      const r = await salvarRespostasRapidas(normalizarRespostas(textos));
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      toast.success("Respostas rápidas salvas.");
      router.refresh();
      aoFechar();
    });
  }
  return (
    <Dialog open onOpenChange={(aberto) => !aberto && aoFechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Respostas rápidas</DialogTitle>
          <DialogDescription>
            Os atalhos em cima da caixa de mensagem, para toda a equipe. Até {MAXIMO_DE_RESPOSTAS}, de até {LETRAS_DA_RESPOSTA} letras.
          </DialogDescription>
        </DialogHeader>
        <ol className="flex flex-col gap-2" aria-label="Respostas">
          {lista.map((r, i) => (
            <li key={i} className="flex items-center gap-1.5">
              <Input
                value={r}
                maxLength={LETRAS_DA_RESPOSTA}
                aria-label={`Resposta ${i + 1}`}
                onChange={(e) => setLista((l) => l.map((x, k) => (k === i ? e.target.value : x)))}
                className="h-11 flex-1"
              />
              <Button type="button" variant="ghost" size="icon" className="size-11" aria-label="Subir" disabled={i === 0} onClick={() => mover(i, -1)}>
                <ArrowUp aria-hidden />
              </Button>
              <Button type="button" variant="ghost" size="icon" className="size-11" aria-label="Descer" disabled={i === lista.length - 1} onClick={() => mover(i, 1)}>
                <ArrowDown aria-hidden />
              </Button>
              <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={`Tirar ${r || "esta resposta"}`} onClick={() => setLista((l) => l.filter((_, k) => k !== i))}>
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="h-11 px-3" disabled={lista.length >= MAXIMO_DE_RESPOSTAS} onClick={() => setLista((l) => [...l, ""])}>
            <Plus aria-hidden /> Acrescentar
          </Button>
          <Button type="button" variant="ghost" className="h-11 px-3" onClick={() => setLista([...RESPOSTAS_PADRAO])}>
            Voltar às padrão
          </Button>
        </div>
        <DialogFooter>
          <Button type="button" className="h-11 px-4" disabled={salvando} onClick={() => salvar(lista)}>
            {salvando ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
