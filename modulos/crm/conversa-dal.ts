import "server-only";
import { criarClienteServidor } from "@/lib/supabase/server";
import { oQueFaltaNoWhatsapp } from "@/lib/whatsapp/config";
import { variavel } from "@/lib/seguranca/comum";

// Leituras do WhatsApp para as telas (pela RLS de quem pede): a caixa de conversas, o estado do
// número e a configuração dos lembretes e da IA.

export interface ConversaNaCaixa {
  id: string;
  nome: string;
  telefone_chave: string | null;
  ultima_mensagem_em: string;
  ultima_mensagem_texto: string | null;
  nao_lidas: number;
  ia_pausada_ate: string | null;
  status: string;
}

export async function caixaDeConversas(filtro: { soNaoLidas?: boolean; busca?: string } = {}): Promise<ConversaNaCaixa[]> {
  const supabase = await criarClienteServidor();
  let q = supabase
    .from("lead")
    .select("id, nome, telefone_chave, ultima_mensagem_em, ultima_mensagem_texto, nao_lidas, ia_pausada_ate, status")
    .not("ultima_mensagem_em", "is", null)
    .order("ultima_mensagem_em", { ascending: false })
    .limit(100);
  if (filtro.soNaoLidas) q = q.gt("nao_lidas", 0);
  const busca = filtro.busca?.trim().replace(/[%_,()]/g, " ").slice(0, 60);
  if (busca) q = q.or(`nome.ilike.%${busca}%,telefone_chave.ilike.%${busca.replace(/\D/g, "") || busca}%`);
  const { data } = await q;
  return (data ?? []) as ConversaNaCaixa[];
}

export interface EstadoDoWhatsappNaTela {
  falta: string[];
  temChaveDaAnthropic: boolean;
  canal: { estado: string; numero: string | null; conectado_em: string | null; falhas_de_saude: number } | null;
  lembretes: { confirmacao_ativa: boolean; lembrete_24h_ativo: boolean; lembrete_2h_ativo: boolean; texto_confirmacao: string; texto_24h: string; texto_2h: string } | null;
  ia: { ativa: boolean; nome: string; modelo: string; dados_da_empresa: string | null; horario: string | null; teto_dia_usd: number } | null;
  gastoDeHojeUsd: number | null;
}

export async function estadoDoWhatsappNaTela(): Promise<EstadoDoWhatsappNaTela> {
  const supabase = await criarClienteServidor();
  const inicioDoDia = new Date();
  inicioDoDia.setHours(0, 0, 0, 0);
  const [canal, lembretes, ia, turnos] = await Promise.all([
    supabase.from("whatsapp_canal").select("estado, numero, conectado_em, falhas_de_saude").limit(1).maybeSingle(),
    supabase.from("whatsapp_lembretes").select("confirmacao_ativa, lembrete_24h_ativo, lembrete_2h_ativo, texto_confirmacao, texto_24h, texto_2h").limit(1).maybeSingle(),
    supabase.from("ia_config").select("ativa, nome, modelo, dados_da_empresa, horario, teto_dia_usd").limit(1).maybeSingle(),
    supabase.from("ia_turno").select("custo_usd").gte("criado_em", inicioDoDia.toISOString()),
  ]);
  const gasto = turnos.error ? null : ((turnos.data ?? []) as { custo_usd: number }[]).reduce((s, t) => s + Number(t.custo_usd || 0), 0);
  return {
    falta: oQueFaltaNoWhatsapp(),
    temChaveDaAnthropic: !!variavel("ANTHROPIC_API_KEY"),
    canal: (canal.data as EstadoDoWhatsappNaTela["canal"]) ?? null,
    lembretes: (lembretes.data as EstadoDoWhatsappNaTela["lembretes"]) ?? null,
    ia: ia.data ? { ...(ia.data as NonNullable<EstadoDoWhatsappNaTela["ia"]>), teto_dia_usd: Number((ia.data as { teto_dia_usd: number }).teto_dia_usd) } : null,
    gastoDeHojeUsd: gasto,
  };
}
