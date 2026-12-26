"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { exigirUsuario } from "@/lib/auth/sessao";
import { pode } from "@/modulos/registro";
import { criarClienteServidor } from "@/lib/supabase/server";
import { instanteDe } from "@/lib/agenda/fuso";
import { fusoDaEmpresa } from "@/lib/agenda/fuso-da-empresa";
import { fusoValido } from "@/lib/agenda/fuso";
import { validarHorario } from "@/lib/agenda/regras";
import { STATUS_COMPROMISSO, type LeadResumo, type StatusCompromisso } from "@/lib/agenda/tipos";
import { PERMISSOES_AGENDA } from "./manifest";
import { buscarLeads, ocupadosEntre, regraEfetiva } from "./dal";

// Server Actions da Agenda. Validam com zod, conferem a regra de horário em
// lib/agenda/regras.ts (mensagem amigável) e deixam o banco dar a palavra final:
// o trigger fn_sem_conflito_agenda responde 23P01, que vira "Esse horário conflita com …".

export type Resultado<T = null> = { ok: true; dados: T } | { ok: false; erro: string; motivo?: string; conflito?: boolean };

const UUID = z.uuid();

const EsquemaNovoCompromisso = z.object({
  titulo: z.string().trim().min(1, "Dê um título ao compromisso.").max(120, "Título com até 120 letras."),
  dia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Escolha o dia."),
  hora: z.string().regex(/^\d{2}:\d{2}$/, "Escolha a hora."),
  duracao_min: z.coerce.number().int().min(15, "Mínimo de 15 minutos.").max(480, "Máximo de 8 horas."),
  lead_id: UUID.nullable().optional(),
  /** Nulo = empresa inteira (bloqueia a agenda de todos). Ausente = quem está marcando. */
  responsavel_id: UUID.nullable().optional(),
  observacoes: z.string().trim().max(2000, "Observações com até 2000 letras.").optional(),
  forcar: z.boolean().optional(),
});
export type NovoCompromisso = z.input<typeof EsquemaNovoCompromisso>;

function mensagemDoZod(erro: z.ZodError): string {
  return erro.issues[0]?.message ?? "Confira os campos.";
}

/** Acorda o motor de automações (frente 10) depois da resposta: o gatilho `agendamento` já está na fila. */
function acordarMotor(motivo: string) {
  after(() =>
    import("@/lib/automacoes/motor")
      .then((m: { rodarSePossivel?: (motivo?: string) => Promise<unknown> }) => m.rodarSePossivel?.(motivo))
      .catch(() => {}),
  );
}

export async function criarCompromisso(entrada: NovoCompromisso): Promise<Resultado<{ id: string }>> {
  const usuario = await exigirUsuario();
  const lido = EsquemaNovoCompromisso.safeParse(entrada);
  if (!lido.success) return { ok: false, erro: mensagemDoZod(lido.error) };
  const dados = lido.data;

  const responsavelId = dados.responsavel_id === undefined ? usuario.id : dados.responsavel_id;
  const regra = await regraEfetiva(responsavelId);
  const inicio = instanteDe(dados.dia, dados.hora, regra.fuso);
  if (!inicio) return { ok: false, erro: "Dia ou hora inválidos." };
  const fim = new Date(inicio.getTime() + dados.duracao_min * 60_000);

  const podeForcar = pode(usuario, PERMISSOES_AGENDA.forcar);
  const forcar = Boolean(dados.forcar) && podeForcar;
  const ocupados = await ocupadosEntre(new Date(inicio.getTime() - 24 * 3_600_000), new Date(fim.getTime() + 24 * 3_600_000), responsavelId);
  const validacao = validarHorario(regra, inicio, fim, new Date(), ocupados);
  if (!validacao.ok) {
    const inegociavel = validacao.motivo === "duracao_invalida" || validacao.motivo === "passado";
    if (!forcar || inegociavel) {
      return {
        ok: false,
        erro: podeForcar && !inegociavel ? `${validacao.mensagem} Você pode forçar a marcação.` : validacao.mensagem,
        motivo: validacao.motivo,
        conflito: validacao.motivo === "conflito",
      };
    }
  }

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("compromisso")
    .insert({
      titulo: dados.titulo,
      inicio_em: inicio.toISOString(),
      fim_em: fim.toISOString(),
      lead_id: dados.lead_id ?? null,
      responsavel_id: responsavelId,
      observacoes: dados.observacoes || null,
      forcado: forcar,
    })
    .select("id")
    .single();
  if (error) return { ok: false, ...traduzirErro(error) };

  revalidatePath("/agenda");
  revalidatePath("/");
  acordarMotor("agenda.marcado");
  return { ok: true, dados: { id: (data as { id: string }).id } };
}

function traduzirErro(error: { code?: string; message: string; hint?: string | null }): { erro: string; motivo?: string; conflito?: boolean } {
  if (error.code === "23P01") return { erro: error.message.replace(/^.*?(Esse horário)/, "$1"), motivo: "conflito", conflito: true };
  if (error.code === "42501") return { erro: "Você não tem permissão para isso. Só um administrador pode forçar um horário." };
  if (error.code === "23514") return { erro: "O fim precisa vir depois do início, e o compromisso não pode passar de 24 horas." };
  console.error("[agenda] erro do banco:", error.code, error.message);
  return { erro: "Não deu para salvar agora. Tente de novo." };
}

export async function mudarStatus(id: string, status: StatusCompromisso): Promise<Resultado> {
  await exigirUsuario();
  if (!UUID.safeParse(id).success || !STATUS_COMPROMISSO.includes(status)) return { ok: false, erro: "Pedido inválido." };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.from("compromisso").update({ status }).eq("id", id).select("id");
  if (error) return { ok: false, ...traduzirErro(error) };
  if (!data || data.length === 0) return { ok: false, erro: "Compromisso não encontrado." };
  revalidatePath("/agenda");
  revalidatePath("/");
  acordarMotor(`agenda.${status}`);
  return { ok: true, dados: null };
}

export async function cancelar(id: string): Promise<Resultado> {
  return mudarStatus(id, "cancelado");
}

/** Busca de leads para o campo do formulário (até 8). */
export async function buscarLeadsAcao(termo: string): Promise<LeadResumo[]> {
  await exigirUsuario();
  return buscarLeads(String(termo ?? ""), 8);
}

// ─── Regras (admin) ─────────────────────────────────────────────────────────

const HORA = z.string().regex(/^\d{2}:\d{2}$/, "Hora no formato 08:00.");

const EsquemaRegra = z
  .object({
    id: UUID.optional(),
    /** Nulo = regra da empresa inteira. */
    responsavel_id: UUID.nullable(),
    dias_semana: z.array(z.number().int().min(1).max(7)).min(1, "Escolha ao menos um dia."),
    hora_inicio: HORA,
    hora_fim: HORA,
    duracao_padrao_min: z.coerce.number().int().min(15).max(480),
    intervalo_min: z.coerce.number().int().min(0).max(240),
    aviso_minimo_min: z.coerce.number().int().min(0).max(10080),
    fuso: z.string().min(3).max(64).refine(fusoValido, "Fuso horário desconhecido."),
  })
  .refine((r) => r.hora_fim > r.hora_inicio, { message: "O fim do expediente precisa vir depois do início.", path: ["hora_fim"] });
export type EntradaRegra = z.input<typeof EsquemaRegra>;

export async function salvarRegra(entrada: EntradaRegra): Promise<Resultado<{ id: string }>> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, PERMISSOES_AGENDA.regras)) return { ok: false, erro: "Só administradores mudam as regras." };
  const lido = EsquemaRegra.safeParse(entrada);
  if (!lido.success) return { ok: false, erro: mensagemDoZod(lido.error) };
  const { id, ...campos } = lido.data;
  const linha = { ...campos, dias_semana: [...new Set(campos.dias_semana)].sort((a, b) => a - b) };

  const supabase = await criarClienteServidor();
  const resposta = id
    ? await supabase.from("regra_agenda").update(linha).eq("id", id).select("id").single()
    : await supabase.from("regra_agenda").insert(linha).select("id").single();
  if (resposta.error) {
    if (resposta.error.code === "23505") return { ok: false, erro: "Já existe uma regra para esse responsável. Edite a que está na lista." };
    if (resposta.error.code === "42501") return { ok: false, erro: "Só administradores mudam as regras." };
    console.error("[agenda] regra:", resposta.error.code, resposta.error.message);
    return { ok: false, erro: "Não deu para salvar a regra agora." };
  }
  revalidatePath("/agenda/regras");
  revalidatePath("/agenda");
  return { ok: true, dados: { id: (resposta.data as { id: string }).id } };
}

export async function apagarRegra(id: string): Promise<Resultado> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, PERMISSOES_AGENDA.regras)) return { ok: false, erro: "Só administradores mudam as regras." };
  if (!UUID.safeParse(id).success) return { ok: false, erro: "Pedido inválido." };
  const supabase = await criarClienteServidor();
  const { error, data } = await supabase.from("regra_agenda").delete().eq("id", id).not("responsavel_id", "is", null).select("id");
  if (error) return { ok: false, erro: "Não deu para apagar a regra agora." };
  if (!data || data.length === 0) return { ok: false, erro: "A regra da empresa não pode ser apagada; edite os horários." };
  revalidatePath("/agenda/regras");
  return { ok: true, dados: null };
}

/** Garante a regra padrão da empresa (chamada pela tela de Regras quando não há nenhuma). */
export async function semearRegraDaEmpresa(): Promise<Resultado> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, PERMISSOES_AGENDA.regras)) return { ok: false, erro: "Só administradores mudam as regras." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.rpc("fn_semear_regra_agenda", { p_empresa_id: usuario.empresa_id });
  if (error) return { ok: false, erro: "Não deu para criar a regra padrão." };
  revalidatePath("/agenda/regras");
  return { ok: true, dados: null };
}

/** Fuso da empresa para a tela (expõe o helper do servidor às Server Actions). */
export async function fusoAtual(): Promise<string> {
  await exigirUsuario();
  return fusoDaEmpresa();
}
