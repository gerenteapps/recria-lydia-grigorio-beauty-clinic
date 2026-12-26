import { cn } from "@/lib/utils";
import {
  ROTULO_DA_ASSINATURA,
  ROTULO_DA_COBRANCA,
  ROTULO_DO_STATUS_DO_EVENTO,
  TOM_DA_ASSINATURA,
  TOM_DA_COBRANCA,
  TOM_DO_STATUS_DO_EVENTO,
  type StatusAssinatura,
  type StatusCobranca,
  type Tom,
} from "@/modulos/assinaturas/status";

// Pílula de status (Ativa/Pendente/Atrasada/Cancelada…): só variáveis do tema, nunca hex.
// O texto sempre acompanha a cor (não depende só dela para ser entendido).

const CORES: Record<Tom, { fundo: string; ponto: string }> = {
  sucesso: { fundo: "border-sucesso/25 bg-sucesso/10 text-sucesso-texto", ponto: "bg-sucesso" },
  aviso: { fundo: "border-aviso/25 bg-aviso/10 text-aviso-texto", ponto: "bg-aviso" },
  erro: { fundo: "border-erro/25 bg-erro/10 text-erro-texto", ponto: "bg-erro" },
  info: { fundo: "border-info/25 bg-info/10 text-info-texto", ponto: "bg-info" },
  neutro: { fundo: "border-borda bg-superficie-2 text-texto-secundario", ponto: "bg-texto-secundario" },
};

type Props =
  | { tipo: "assinatura"; status: StatusAssinatura; rotulo?: string; className?: string }
  | { tipo: "cobranca"; status: StatusCobranca; rotulo?: string; className?: string }
  | { tipo: "evento"; status: string; rotulo?: string; className?: string };

export function PilulaDeStatus(props: Props) {
  const tom: Tom =
    props.tipo === "assinatura" ? TOM_DA_ASSINATURA[props.status] : props.tipo === "cobranca" ? TOM_DA_COBRANCA[props.status] : (TOM_DO_STATUS_DO_EVENTO[props.status] ?? "neutro");
  const rotulo =
    props.rotulo ??
    (props.tipo === "assinatura" ? ROTULO_DA_ASSINATURA[props.status] : props.tipo === "cobranca" ? ROTULO_DA_COBRANCA[props.status] : (ROTULO_DO_STATUS_DO_EVENTO[props.status] ?? props.status));
  const cor = CORES[tom] ?? CORES.neutro;
  return (
    <span className={cn("inline-flex h-6 shrink-0 items-center gap-1.5 rounded-selo border px-2.5 text-xs font-medium whitespace-nowrap", cor.fundo, props.className)}>
      <span aria-hidden className={cn("size-1.5 rounded-full", cor.ponto)} />
      {rotulo}
    </span>
  );
}
