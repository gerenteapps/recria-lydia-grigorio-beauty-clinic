"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { DefinicaoSchema, errosDe, LIMITES, problemasDoNome, validarDefinicao } from "@/lib/automacoes/definicao";
import type { ResultadoDaSimulacao } from "@/lib/automacoes/simulacao";
import type { Definicao } from "@/lib/automacoes/tipos";
import { exigirUsuario } from "@/lib/auth/sessao";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { criarClienteServidor } from "@/lib/supabase/server";
import { pode } from "@/modulos/registro";
import { automacaoPorId, buscarLeads, idValido } from "./dal";
import { PERMISSOES_AUTOMACOES } from "./manifest";
import type { LeadParaTeste, Resultado } from "./tipos";

// Server Actions das Automações. A sessão é conferida aqui (exigirUsuario + pode) e a
// escrita vai pelas RPCs service role da 0005 (automacao_salvar versiona; mudar_status;
// apagar), sempre com a empresa de quem pede. O modo simulação ⇄ real vai pela RPC com a
// sessão da pessoa (o banco confere fn_eh_admin de novo). Só funções async saem daqui.

const SEM_PERMISSAO = "Só o admin cria, edita e liga automações.";

const EsquemaSalvar = z.object({
  id: z.uuid().nullable().optional(),
  nome: z.string().trim().max(LIMITES.nomeMax + 10),
  descricao: z.string().trim().max(LIMITES.descricaoMax).nullable().optional(),
  definicao: z.unknown(),
  /** "ativa" ativa; "rascunho" guarda sem ligar; ausente mantém o status de agora. */
  status: z.enum(["rascunho", "ativa"]).nullable().optional(),
  versaoEsperada: z.number().int().min(1).nullable().optional(),
  /** Execuções no meio da versão anterior: seguem (padrão) ou são canceladas. */
  emAndamento: z.enum(["continuar", "cancelar"]).nullable().optional(),
});
export type EntradaDeSalvar = z.input<typeof EsquemaSalvar>;

const MENSAGEM_DO_CODIGO: Record<string, string> = {
  VERSAO: "Alguém salvou esta automação enquanto você editava. Recarregue a página para ver a versão nova.",
  NAO_ENCONTRADA: "Esta automação não existe mais.",
  SEM_GATILHO: "Escolha o que dispara a automação antes de ligar.",
  NAO_ATIVA: "A automação não está ativa.",
};

function tamanho(texto: string): number {
  return new TextEncoder().encode(texto).length;
}

type RespostaDaRpc = { ok?: boolean; codigo?: string; automacao?: { id: string; versao: number; status: string } } | null;

export async function salvarAutomacao(entrada: EntradaDeSalvar): Promise<Resultado<{ id: string; versao: number; status: string }>> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, PERMISSOES_AUTOMACOES.escrever)) return { ok: false, erro: SEM_PERMISSAO };
  const lido = EsquemaSalvar.safeParse(entrada);
  if (!lido.success) return { ok: false, erro: "Confira os campos da automação." };
  const e = lido.data;

  const def = DefinicaoSchema.safeParse(e.definicao);
  if (!def.success) {
    const caminho = def.error.issues[0]?.path.join(".") ?? "";
    return { ok: false, erro: `A automação tem um campo inválido${caminho ? ` (${caminho})` : ""}.` };
  }
  const definicao = def.data as Definicao;
  if (tamanho(JSON.stringify(definicao)) > LIMITES.definicaoBytes) return { ok: false, erro: "A automação ficou grande demais (128 KB)." };

  const atual = e.id ? await automacaoPorId(e.id) : null;
  if (e.id && !atual) return { ok: false, erro: MENSAGEM_DO_CODIGO.NAO_ENCONTRADA! };
  const statusFinal = e.status ?? atual?.status ?? "rascunho";
  const nivel = statusFinal === "rascunho" ? "rascunho" : "completa";
  const erros = errosDe([...problemasDoNome(e.nome, e.descricao), ...validarDefinicao(definicao, { nivel })]);
  if (erros.length > 0) return { ok: false, erro: erros[0]!.mensagem };

  const dados: Record<string, unknown> = { nome: e.nome, descricao: e.descricao || null, definicao };
  if (e.status) dados.status = e.status;
  const admin = criarClienteAdmin();
  const { data, error } = await admin.rpc("automacao_salvar", {
    p_empresa_id: usuario.empresa_id,
    p_id: e.id ?? null,
    p_usuario_id: usuario.id,
    p_dados: dados,
    p_versao_esperada: e.versaoEsperada ?? null,
    p_em_andamento: e.emAndamento ?? null,
  });
  if (error) {
    console.error("[automacoes] salvar:", error.code, error.message);
    if (error.code === "23514") return { ok: false, erro: "Confira o nome (3 a 120 letras) e o tamanho da automação." };
    return { ok: false, erro: "Não deu para salvar agora. Tente de novo." };
  }
  const r = data as RespostaDaRpc;
  if (!r?.ok || !r.automacao) return { ok: false, erro: MENSAGEM_DO_CODIGO[r?.codigo ?? ""] ?? "Não deu para salvar agora. Tente de novo." };
  revalidatePath("/automacoes");
  return { ok: true, dados: { id: r.automacao.id, versao: r.automacao.versao, status: r.automacao.status } };
}

export async function mudarStatus(id: string, status: "ativa" | "pausada"): Promise<Resultado<{ status: string }>> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, PERMISSOES_AUTOMACOES.escrever)) return { ok: false, erro: SEM_PERMISSAO };
  if (!idValido(id) || (status !== "ativa" && status !== "pausada")) return { ok: false, erro: "Pedido inválido." };
  if (status === "ativa") {
    const atual = await automacaoPorId(id);
    if (!atual) return { ok: false, erro: MENSAGEM_DO_CODIGO.NAO_ENCONTRADA! };
    const erros = errosDe(validarDefinicao(atual.definicao, { nivel: "completa" }));
    if (erros.length > 0) return { ok: false, erro: `Antes de ligar: ${erros[0]!.mensagem}` };
  }
  const { data, error } = await criarClienteAdmin().rpc("automacao_mudar_status", { p_empresa_id: usuario.empresa_id, p_id: id, p_usuario_id: usuario.id, p_status: status, p_motivo: null });
  if (error) {
    console.error("[automacoes] mudar status:", error.code, error.message);
    return { ok: false, erro: "Não deu para mudar agora. Tente de novo." };
  }
  const r = data as RespostaDaRpc;
  if (!r?.ok) return { ok: false, erro: MENSAGEM_DO_CODIGO[r?.codigo ?? ""] ?? "Não deu para mudar agora. Tente de novo." };
  revalidatePath("/automacoes");
  return { ok: true, dados: { status } };
}

export async function apagarAutomacao(id: string): Promise<Resultado<{ canceladas: number }>> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, PERMISSOES_AUTOMACOES.escrever)) return { ok: false, erro: SEM_PERMISSAO };
  if (!idValido(id)) return { ok: false, erro: "Pedido inválido." };
  const { data, error } = await criarClienteAdmin().rpc("automacao_apagar", { p_empresa_id: usuario.empresa_id, p_id: id, p_usuario_id: usuario.id });
  if (error) {
    console.error("[automacoes] apagar:", error.code, error.message);
    return { ok: false, erro: "Não deu para apagar agora. Tente de novo." };
  }
  const r = data as { ok?: boolean; codigo?: string; canceladas?: number } | null;
  if (!r?.ok) return { ok: false, erro: MENSAGEM_DO_CODIGO[r?.codigo ?? ""] ?? "Não deu para apagar agora." };
  revalidatePath("/automacoes");
  return { ok: true, dados: { canceladas: Number(r.canceladas) || 0 } };
}

/** Modo simulação ⇄ real (admin). A RPC roda com a sessão: o banco confere fn_eh_admin. */
export async function mudarModo(modo: "simulacao" | "real"): Promise<Resultado<{ modo: string }>> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, PERMISSOES_AUTOMACOES.modo)) return { ok: false, erro: "Só o admin muda o modo das automações." };
  if (modo !== "simulacao" && modo !== "real") return { ok: false, erro: "Modo inválido." };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("automacao_controle_mudar_modo", { p_modo: modo });
  if (error) {
    console.error("[automacoes] mudar modo:", error.code, error.message);
    return { ok: false, erro: error.code === "42501" ? "Só o admin muda o modo das automações." : "Não deu para mudar o modo agora. Tente de novo." };
  }
  revalidatePath("/automacoes");
  return { ok: true, dados: { modo: (data as { modo?: string } | null)?.modo ?? modo } };
}

/** "Testar com um lead": só o preparar de cada passo; nada é gravado nem enviado. */
export async function simular(entrada: { definicao: unknown; leadId: string; automacaoId?: string | null; nome?: string | null }): Promise<Resultado<ResultadoDaSimulacao>> {
  const usuario = await exigirUsuario();
  if (!pode(usuario, PERMISSOES_AUTOMACOES.escrever)) return { ok: false, erro: SEM_PERMISSAO };
  if (!idValido(entrada.leadId)) return { ok: false, erro: "Escolha um lead." };
  if (tamanho(JSON.stringify(entrada.definicao ?? null)) > LIMITES.definicaoBytes) return { ok: false, erro: "A automação ficou grande demais (128 KB)." };
  try {
    const { motorPadrao } = await import("@/lib/automacoes/motor");
    const motor = await motorPadrao();
    const r = await motor.simular({
      definicao: entrada.definicao,
      leadId: entrada.leadId,
      empresaId: usuario.empresa_id,
      usuarioId: usuario.id,
      ...(entrada.automacaoId && idValido(entrada.automacaoId) ? { automacaoId: entrada.automacaoId } : {}),
      nome: entrada.nome?.trim() || "Automação em teste",
    });
    return { ok: true, dados: r };
  } catch (e) {
    console.error("[automacoes] simular:", e instanceof Error ? e.message : e);
    return { ok: false, erro: "Não deu para testar agora. Tente de novo." };
  }
}

export async function buscarLeadsParaTeste(termo: string): Promise<LeadParaTeste[]> {
  await exigirUsuario();
  return buscarLeads(String(termo ?? ""));
}
