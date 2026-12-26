"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { fusoValido, nomeDoDia } from "@/lib/agenda/fuso";
import { descreverRegra, normalizarRegra, REGRA_PADRAO, type RegraAgenda } from "@/lib/agenda/regras";
import type { Pessoa, RegraAgendaLinha } from "@/lib/agenda/tipos";
import { apagarRegra, salvarRegra } from "@/modulos/agenda/acoes";

// Formulário de uma regra de agenda (da empresa ou de um responsável): dias atendidos,
// expediente, duração padrão, respiro, antecedência e fuso. Mostra a frase da regra ao vivo.

const CAMPO = "h-11 w-full rounded-controle border border-input bg-transparent px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30";
const DIAS = [1, 2, 3, 4, 5, 6, 7] as const;
const FUSOS_BR = ["America/Sao_Paulo", "America/Bahia", "America/Fortaleza", "America/Recife", "America/Belem", "America/Cuiaba", "America/Manaus", "America/Rio_Branco", "America/Noronha"];
const DURACOES = [15, 20, 30, 45, 60, 90, 120, 180, 240];
const INTERVALOS = [0, 5, 10, 15, 30, 60];
const AVISOS: { valor: number; rotulo: string }[] = [
  { valor: 0, rotulo: "Nenhuma" },
  { valor: 30, rotulo: "30 min" },
  { valor: 60, rotulo: "1 hora" },
  { valor: 120, rotulo: "2 horas" },
  { valor: 240, rotulo: "4 horas" },
  { valor: 1440, rotulo: "1 dia" },
  { valor: 2880, rotulo: "2 dias" },
];

export function FormularioRegra({ regra, responsavelId, titulo, aoFechar }: { regra: RegraAgendaLinha | null; responsavelId: string | null; titulo: string; aoFechar?: () => void }) {
  const router = useRouter();
  const id = useId();
  const base: RegraAgenda = regra ?? REGRA_PADRAO;
  const [dias, setDias] = useState<number[]>(base.dias_semana);
  const [horaInicio, setHoraInicio] = useState(base.hora_inicio);
  const [horaFim, setHoraFim] = useState(base.hora_fim);
  const [duracao, setDuracao] = useState(String(base.duracao_padrao_min));
  const [intervalo, setIntervalo] = useState(String(base.intervalo_min));
  const [aviso, setAviso] = useState(String(base.aviso_minimo_min));
  const [fuso, setFuso] = useState(base.fuso);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  const previa = normalizarRegra({ dias_semana: dias, hora_inicio: horaInicio, hora_fim: horaFim, duracao_padrao_min: Number(duracao), intervalo_min: Number(intervalo), aviso_minimo_min: Number(aviso), fuso });
  const fusos = FUSOS_BR.includes(fuso) ? FUSOS_BR : [fuso, ...FUSOS_BR];

  function alternarDia(d: number) {
    setDias((atual) => (atual.includes(d) ? atual.filter((x) => x !== d) : [...atual, d].sort((a, b) => a - b)));
  }

  function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (dias.length === 0) {
      setErro("Escolha ao menos um dia de atendimento.");
      return;
    }
    if (horaFim <= horaInicio) {
      setErro("O fim do expediente precisa vir depois do início.");
      return;
    }
    if (!fusoValido(fuso)) {
      setErro("Fuso horário desconhecido.");
      return;
    }
    iniciar(async () => {
      const r = await salvarRegra({ id: regra?.id, responsavel_id: responsavelId, dias_semana: dias, hora_inicio: horaInicio, hora_fim: horaFim, duracao_padrao_min: Number(duracao), intervalo_min: Number(intervalo), aviso_minimo_min: Number(aviso), fuso });
      if (!r.ok) {
        setErro(r.erro);
        return;
      }
      toast.success("Regra salva.");
      aoFechar?.();
      router.refresh();
    });
  }

  function apagar() {
    if (!regra || !responsavelId) return;
    if (!window.confirm(`Apagar a regra de ${titulo}? Os compromissos dessa pessoa passam a seguir a regra da empresa.`)) return;
    iniciar(async () => {
      const r = await apagarRegra(regra.id);
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      toast.success("Regra apagada.");
      router.refresh();
    });
  }

  return (
    <form onSubmit={salvar} className="respiro-cartao flex flex-col gap-4 rounded-cartao border bg-card text-card-foreground" aria-labelledby={`${id}-titulo`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id={`${id}-titulo`} className="text-h3 font-titulos">
            {titulo}
          </h2>
          <p className="text-sm text-muted-foreground">{descreverRegra(previa)}</p>
        </div>
        {regra && responsavelId && (
          <Button type="button" variant="ghost" className="h-11 text-destructive hover:text-destructive" onClick={apagar} disabled={pendente}>
            <Trash2 /> Apagar
          </Button>
        )}
      </div>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="text-sm font-medium">Dias de atendimento</legend>
        <div className="flex flex-wrap gap-1.5" role="group">
          {DIAS.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={dias.includes(d)}
              onClick={() => alternarDia(d)}
              className={cn(
                "h-11 min-w-11 rounded-controle border px-2 text-sm font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                dias.includes(d) ? "border-primary bg-primary/15 text-primary-texto" : "border-input text-muted-foreground",
              )}
            >
              {nomeDoDia(d, "curto")}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-inicio`}>Início do expediente</Label>
          <input id={`${id}-inicio`} type="time" step={900} value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} className={CAMPO} required />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-fim`}>Fim do expediente</Label>
          <input id={`${id}-fim`} type="time" step={900} value={horaFim} onChange={(e) => setHoraFim(e.target.value)} className={CAMPO} required />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-duracao`}>Duração padrão</Label>
          <select id={`${id}-duracao`} value={duracao} onChange={(e) => setDuracao(e.target.value)} className={CAMPO}>
            {[...new Set([...DURACOES, Number(duracao)])]
              .sort((a, b) => a - b)
              .map((min) => (
                <option key={min} value={String(min)}>
                  {min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, "0") : ""}`}
                </option>
              ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-intervalo`}>Intervalo entre compromissos</Label>
          <select id={`${id}-intervalo`} value={intervalo} onChange={(e) => setIntervalo(e.target.value)} className={CAMPO}>
            {[...new Set([...INTERVALOS, Number(intervalo)])]
              .sort((a, b) => a - b)
              .map((min) => (
                <option key={min} value={String(min)}>
                  {min === 0 ? "Nenhum" : `${min} min`}
                </option>
              ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-aviso`}>Antecedência mínima</Label>
          <select id={`${id}-aviso`} value={aviso} onChange={(e) => setAviso(e.target.value)} className={CAMPO}>
            {(AVISOS.some((a) => a.valor === Number(aviso)) ? AVISOS : [...AVISOS, { valor: Number(aviso), rotulo: `${aviso} min` }]).map((a) => (
              <option key={a.valor} value={String(a.valor)}>
                {a.rotulo}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-fuso`}>Fuso horário</Label>
          <select id={`${id}-fuso`} value={fuso} onChange={(e) => setFuso(e.target.value)} className={CAMPO}>
            {fusos.map((f) => (
              <option key={f} value={f}>
                {f.replace("America/", "").replace("_", " ")}
              </option>
            ))}
          </select>
        </div>
      </div>

      {erro && (
        <p role="alert" className="rounded-dentro border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-erro-texto">
          {erro}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        {aoFechar && (
          <Button type="button" variant="ghost" className="h-11" onClick={aoFechar} disabled={pendente}>
            Cancelar
          </Button>
        )}
        <Button type="submit" className="h-11" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />} {regra ? "Salvar regra" : "Criar regra"}
        </Button>
      </div>
    </form>
  );
}

/** Regras próprias por responsável + seletor para criar a de quem ainda não tem. */
export function RegrasPorResponsavel({ regras, pessoas }: { regras: RegraAgendaLinha[]; pessoas: Pessoa[] }) {
  const [novo, setNovo] = useState("");
  const semRegra = pessoas.filter((p) => !regras.some((r) => r.responsavel_id === p.id));
  const escolhido = pessoas.find((p) => p.id === novo);
  return (
    <section className="flex flex-col gap-4" aria-labelledby="regras-responsaveis">
      <div>
        <h2 id="regras-responsaveis" className="text-h3 font-titulos">
          Regras por responsável
        </h2>
        <p className="text-sm text-muted-foreground">Uma regra própria vence a da empresa para os compromissos daquela pessoa.</p>
      </div>
      {regras.map((r) => (
        <FormularioRegra key={r.id} regra={r} responsavelId={r.responsavel_id} titulo={r.responsavel?.nome ?? "Responsável"} />
      ))}
      {semRegra.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor="nova-regra-pessoa">Adicionar regra para</Label>
          <select id="nova-regra-pessoa" value={novo} onChange={(e) => setNovo(e.target.value)} className="h-11 rounded-controle border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30">
            <option value="">Escolha a pessoa</option>
            {semRegra.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
        </div>
      )}
      {escolhido && <FormularioRegra key={escolhido.id} regra={null} responsavelId={escolhido.id} titulo={escolhido.nome} aoFechar={() => setNovo("")} />}
    </section>
  );
}
