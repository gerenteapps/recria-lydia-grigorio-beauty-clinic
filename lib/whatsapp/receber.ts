import { segredoIgual } from "@/lib/seguranca/comum";
import { lerEvento, tokenDoCorpo, type EventoDoWhatsapp } from "./eventos";

// POST /api/webhooks/whatsapp · o que a UAZAPI manda para a instância do sistema. Sem sessão (fora do
// proxy). Autentica pelo `token` do corpo, que é o da instância (UAZAPI_INSTANCIA_TOKEN): a doc da
// UAZAPI manda validar o token, nunca o owner ou o instanceName sozinhos. Respostas:
//   503 sem UAZAPI_INSTANCIA_TOKEN · 413 corpo > 512 KB · 400 JSON inválido · 401 token errado
//   200 { ok, … } para tudo o que foi tratado ou ignorado (a UAZAPI não precisa tentar de novo)
//   500 se a gravação falhou (aí vale a UAZAPI mandar de novo: a gravação é idempotente)
// Grava a mensagem ANTES de responder; a mídia e a IA vão depois da resposta (agendar = after()).

export type MensagemDoWebhook = Extract<EventoDoWhatsapp, { tipo: "mensagem" }>;

export interface ResultadoDoRegistro {
  leadId: string;
  mensagemId: string;
  leadNovo: boolean;
  repetida: boolean;
}

export interface DependenciasDoWebhook {
  /** UAZAPI_INSTANCIA_TOKEN (null = WhatsApp não configurado). */
  token: string | null;
  registrar(m: MensagemDoWebhook): Promise<ResultadoDoRegistro>;
  atualizarStatus(ids: string[], status: "entregue" | "lida"): Promise<number>;
  atualizarConexao(estado: "conectado" | "desconectado" | "conectando" | "hibernado"): Promise<void>;
  /** Roda depois da resposta (after() na rota; na hora nos testes). */
  agendar(tarefa: () => Promise<void>): void;
  /** Baixa a mídia da mensagem e guarda no Storage. */
  guardarMidia(mensagemId: string): Promise<void>;
  /** A mensagem do lead chegou: a IA entra na fila (se estiver ligada) e responde. */
  aoReceberDoLead(leadId: string): Promise<void>;
  /** O lead nasceu agora: o nome e a foto do WhatsApp (0012). */
  aoCriarLead?(leadId: string): Promise<void>;
  log?: (mensagem: string) => void;
}

const LIMITE = 512 * 1024;
const json = (corpo: unknown, status = 200) => Response.json(corpo, { status, headers: { "Cache-Control": "no-store" } });

export async function tratarWebhookWhatsapp(request: Request, deps: DependenciasDoWebhook): Promise<Response> {
  if (!deps.token) return json({ ok: false, erro: "WhatsApp não configurado (UAZAPI_INSTANCIA_TOKEN)" }, 503);
  const tamanho = Number(request.headers.get("content-length") ?? "0");
  if (tamanho > LIMITE) return json({ ok: false, erro: "corpo grande demais" }, 413);
  const texto = await request.text();
  if (texto.length > LIMITE) return json({ ok: false, erro: "corpo grande demais" }, 413);
  let corpo: unknown;
  try {
    corpo = JSON.parse(texto);
  } catch {
    return json({ ok: false, erro: "JSON inválido" }, 400);
  }
  if (!segredoIgual(tokenDoCorpo(corpo), deps.token)) return json({ ok: false, erro: "não autenticado" }, 401);

  const evento = lerEvento(corpo);
  try {
    switch (evento.tipo) {
      case "ignorado":
        return json({ ok: true, ignorado: evento.motivo });
      case "conexao":
        await deps.atualizarConexao(evento.estado);
        return json({ ok: true, conexao: evento.estado });
      case "recibo": {
        const n = await deps.atualizarStatus(evento.ids, evento.status);
        return json({ ok: true, recibo: evento.status, atualizadas: n });
      }
      case "mensagem": {
        // o eco do que o próprio sistema mandou pela API já está gravado (o webhook nem assina esse eco)
        if (evento.pelaApi) return json({ ok: true, ignorado: "eco do envio pela API" });
        const r = await deps.registrar(evento);
        if (!r.repetida) {
          deps.agendar(async () => {
            try {
              if (evento.temMidia) await deps.guardarMidia(r.mensagemId);
            } catch (e) {
              deps.log?.(`mídia de ${r.mensagemId}: ${e instanceof Error ? e.message : e}`);
            }
            try {
              if (r.leadNovo && deps.aoCriarLead) await deps.aoCriarLead(r.leadId);
            } catch (e) {
              deps.log?.(`contato do lead ${r.leadId}: ${e instanceof Error ? e.message : e}`);
            }
            try {
              if (evento.direcao === "entrada") await deps.aoReceberDoLead(r.leadId);
            } catch (e) {
              deps.log?.(`IA do lead ${r.leadId}: ${e instanceof Error ? e.message : e}`);
            }
          });
        }
        return json({ ok: true, mensagem: r.mensagemId, lead: r.leadId, lead_novo: r.leadNovo, repetida: r.repetida });
      }
    }
  } catch (e) {
    deps.log?.(`webhook ${evento.tipo}: ${e instanceof Error ? e.message : e}`);
    return json({ ok: false, erro: "não deu para gravar" }, 500);
  }
}
