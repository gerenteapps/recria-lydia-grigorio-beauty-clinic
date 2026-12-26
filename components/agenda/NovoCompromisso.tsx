"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { chaveDoDia, diaCivilNoFuso, diaDaChave, formatarDiaCurto, formatarHora, meioDia } from "@/lib/agenda/fuso";
import { descreverRegra, opcoesDeDuracao, proximosHorarios, type RegraAgenda } from "@/lib/agenda/regras";
import type { LeadResumo, Pessoa } from "@/lib/agenda/tipos";
import { buscarLeadsAcao, criarCompromisso } from "@/modulos/agenda/acoes";
import { BuscaDeLead } from "./BuscaDeLead";

// Gaveta "Novo compromisso": título, lead (busca), dia, hora, duração, responsável e
// observações. A regra de horário é conferida no servidor; se recusar, a mensagem aparece
// aqui e, para admin, surge a chave "Forçar". Sugestões de horário livre pela regra ajudam
// a escolher sem tentativa e erro.

const CAMPO = "h-11 w-full rounded-controle border border-input bg-transparent px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30";

export function NovoCompromisso({
  pessoas,
  regra,
  usuarioId,
  podeForcar,
  diaInicial,
  aberto,
  aoAbrir,
}: {
  pessoas: Pessoa[];
  regra: RegraAgenda;
  usuarioId: string;
  podeForcar: boolean;
  diaInicial: string;
  aberto: boolean;
  aoAbrir: (aberto: boolean) => void;
}) {
  const router = useRouter();
  const [titulo, setTitulo] = useState("");
  const [lead, setLead] = useState<LeadResumo | null>(null);
  const [dia, setDia] = useState(diaInicial);
  const [hora, setHora] = useState(regra.hora_inicio);
  const [duracao, setDuracao] = useState(String(regra.duracao_padrao_min));
  const [responsavel, setResponsavel] = useState(usuarioId);
  const [observacoes, setObservacoes] = useState("");
  const [forcar, setForcar] = useState(false);
  const [mostrarForcar, setMostrarForcar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  // O dia escolhido na agenda vira o dia do formulário
  const [diaAnterior, setDiaAnterior] = useState(diaInicial);
  if (diaInicial !== diaAnterior) {
    setDiaAnterior(diaInicial);
    setDia(diaInicial);
  }

  const sugestoes = useMemo(() => {
    const civil = diaDaChave(dia);
    if (!civil) return [];
    return proximosHorarios(regra, meioDia(civil, regra.fuso), { duracaoMin: Number(duracao) || regra.duracao_padrao_min, max: 4, passoMin: 30, diasDeBusca: 7 });
  }, [dia, duracao, regra]);

  function limpar() {
    setTitulo("");
    setLead(null);
    setHora(regra.hora_inicio);
    setDuracao(String(regra.duracao_padrao_min));
    setResponsavel(usuarioId);
    setObservacoes("");
    setForcar(false);
    setMostrarForcar(false);
    setErro(null);
  }

  function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    iniciar(async () => {
      const r = await criarCompromisso({
        titulo,
        dia,
        hora,
        duracao_min: Number(duracao),
        lead_id: lead?.id ?? null,
        responsavel_id: responsavel === "" ? null : responsavel,
        observacoes: observacoes || undefined,
        forcar: forcar && podeForcar,
      });
      if (!r.ok) {
        setErro(r.erro);
        if (podeForcar && r.motivo && r.motivo !== "passado" && r.motivo !== "duracao_invalida") setMostrarForcar(true);
        return;
      }
      toast.success("Compromisso marcado.");
      limpar();
      aoAbrir(false);
      router.refresh();
    });
  }

  return (
    <Sheet open={aberto} onOpenChange={aoAbrir}>
      <SheetTrigger render={<Button type="button" className="h-11" />}>
        <Plus /> Novo compromisso
      </SheetTrigger>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Novo compromisso</SheetTitle>
          <SheetDescription>{descreverRegra(regra)}</SheetDescription>
        </SheetHeader>
        <form onSubmit={salvar} className="flex flex-col gap-4 px-4 pb-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="nc-titulo">Título</Label>
            <Input id="nc-titulo" value={titulo} onChange={(e) => setTitulo(e.target.value)} className="h-11 text-base md:text-sm" required maxLength={120} autoFocus placeholder="Avaliação, reunião, retorno…" />
          </div>
          <BuscaDeLead valor={lead} aoEscolher={setLead} buscar={buscarLeadsAcao} rotulo="Lead (opcional)" />
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="nc-dia">Dia</Label>
              <input id="nc-dia" type="date" value={dia} onChange={(e) => setDia(e.target.value)} className={CAMPO} required />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="nc-hora">Hora</Label>
              <input id="nc-hora" type="time" value={hora} step={900} onChange={(e) => setHora(e.target.value)} className={CAMPO} required />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="nc-duracao">Duração</Label>
              <select id="nc-duracao" value={duracao} onChange={(e) => setDuracao(e.target.value)} className={CAMPO}>
                {opcoesDeDuracao(regra).map((min) => (
                  <option key={min} value={String(min)}>
                    {min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, "0") : ""}`}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="nc-responsavel">Responsável</Label>
              <select id="nc-responsavel" value={responsavel} onChange={(e) => setResponsavel(e.target.value)} className={CAMPO}>
                {pessoas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id === usuarioId ? `${p.nome} (eu)` : p.nome}
                  </option>
                ))}
                {!pessoas.some((p) => p.id === usuarioId) && <option value={usuarioId}>Eu</option>}
                <option value="">Toda a empresa</option>
              </select>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="nc-obs">Observações</Label>
            <textarea id="nc-obs" value={observacoes} onChange={(e) => setObservacoes(e.target.value)} maxLength={2000} rows={3} className={`${CAMPO} h-auto min-h-20 py-2`} placeholder="Opcional" />
          </div>
          {sugestoes.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs text-muted-foreground">Horários livres pela regra</p>
              <div className="flex flex-wrap gap-2">
                {sugestoes.map((s) => (
                  <Button
                    key={s.inicio.toISOString()}
                    type="button"
                    variant="outline"
                    className="h-9 rounded-chip px-3 text-xs"
                    onClick={() => {
                      setDia(chaveDoDia(diaCivilNoFuso(s.inicio, regra.fuso)));
                      setHora(formatarHora(s.inicio, regra.fuso));
                    }}
                  >
                    {formatarDiaCurto(diaCivilNoFuso(s.inicio, regra.fuso), regra.fuso)} · {formatarHora(s.inicio, regra.fuso)}
                  </Button>
                ))}
              </div>
            </div>
          )}
          {erro && (
            <p role="alert" className="rounded-dentro border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-erro-texto">
              {erro}
            </p>
          )}
          {podeForcar && mostrarForcar && (
            <label className="flex min-h-11 items-center justify-between gap-3 rounded-dentro border px-3 py-2 text-sm">
              <span>Forçar a marcação mesmo com conflito ou fora da regra</span>
              <Switch checked={forcar} onCheckedChange={(v) => setForcar(Boolean(v))} aria-label="Forçar a marcação" />
            </label>
          )}
          <SheetFooter className="flex-row justify-end gap-2 p-0 pt-2">
            <SheetClose render={<Button type="button" variant="ghost" className="h-11" />}>Cancelar</SheetClose>
            <Button type="submit" className="h-11" disabled={pendente}>
              {pendente ? <Loader2 className="animate-spin" /> : <CalendarCheck />} Marcar
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
