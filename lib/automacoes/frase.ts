// Automações: a frase legível da regra para os cartões e o editor:
// "Quando um lead entrar em Proposta → esperar 1 dia → criar tarefa para o responsável".
// Puro (tela e servidor).

import { ROTULO_DO_EVENTO_DE_AGENDAMENTO, hostDaUrl } from "./definicao";
import type { AlvoDeEtapa, Definicao, Destinatario, Gatilho, Passo, UnidadeDeTempo } from "./tipos";

export interface NomesParaFrase {
  etapas?: Map<string, string>;
  funis?: Map<string, string>;
  usuarios?: Map<string, string>;
}

/** "2 dias", "1 hora", "30 minutos". */
export function duracao(quantidade: number, unidade: UnidadeDeTempo | string): string {
  const n = Number(quantidade);
  const nomes: Record<string, [string, string]> = { minutos: ["minuto", "minutos"], horas: ["hora", "horas"], dias: ["dia", "dias"] };
  const par = nomes[unidade] ?? ["", ""];
  return `${n} ${n === 1 ? par[0] : par[1]}`.trim();
}

function nomeDaEtapa(id: string, nomes: NomesParaFrase): string {
  return nomes.etapas?.get(id) ?? "uma coluna";
}

function alvo(a: AlvoDeEtapa, nomes: NomesParaFrase, vazio: string): string {
  if (a.tipo === "qualquer") return vazio;
  if (a.tipo === "nome") return a.nome;
  if (a.ids.length === 0) return vazio;
  if (a.ids.length === 1) return nomeDaEtapa(a.ids[0]!, nomes);
  return `${nomeDaEtapa(a.ids[0]!, nomes)} ou outras ${a.ids.length - 1}`;
}

export function fraseDoGatilho(g: Gatilho | null, nomes: NomesParaFrase = {}): string {
  if (!g) return "Quando… (escolha o gatilho)";
  switch (g.tipo) {
    case "lead_criado": {
      const origem = g.origens.length === 1 ? ` pela origem ${g.origens[0]}` : g.origens.length > 1 ? ` por ${g.origens.length} origens` : "";
      const funil = g.funis.length === 1 ? ` no funil ${nomes.funis?.get(g.funis[0]!) ?? "escolhido"}` : "";
      return `Quando um lead novo chegar${funil}${origem}`;
    }
    case "lead_mudou_coluna": {
      const de = alvo(g.de, nomes, "");
      const para = alvo(g.para, nomes, "");
      if (para && de) return `Quando um lead sair de ${de} para ${para}`;
      if (para) return `Quando um lead entrar em ${para}`;
      if (de) return `Quando um lead sair de ${de}`;
      return "Quando um lead mudar de coluna";
    }
    case "responsavel_mudou": {
      if (g.para_usuarios.length === 1) return `Quando um lead passar para ${nomes.usuarios?.get(g.para_usuarios[0]!) ?? "a pessoa escolhida"}`;
      return "Quando o responsável de um lead mudar";
    }
    case "agendamento": {
      const evs = g.eventos.map((e) => ROTULO_DO_EVENTO_DE_AGENDAMENTO[e]);
      if (evs.length === 0) return "Quando um compromisso mudar";
      return `Quando um compromisso for ${evs.join(" ou ")}`;
    }
    case "parado_na_coluna": {
      const onde = g.etapas.length === 1 ? nomeDaEtapa(g.etapas[0]!, nomes) : g.etapas.length > 1 ? `${nomeDaEtapa(g.etapas[0]!, nomes)} ou outras ${g.etapas.length - 1}` : "uma coluna";
      return `Quando um lead ficar ${duracao(g.quantidade, g.unidade)} parado em ${onde}`;
    }
    default:
      return "Quando…";
  }
}

export function nomeDoDestinatario(d: Destinatario | { tipo: "ninguem" } | null | undefined, nomes: NomesParaFrase = {}): string {
  if (!d) return "ninguém";
  switch (d.tipo) {
    case "responsavel_do_lead":
      return "o responsável";
    case "dono":
      return "quem criou a automação";
    case "usuario":
      return nomes.usuarios?.get(d.id) ?? "a pessoa escolhida";
    case "ninguem":
      return "ninguém";
    default:
      return "alguém";
  }
}

export function fraseDoPasso(p: Passo, nomes: NomesParaFrase = {}): string {
  switch (p.tipo) {
    case "esperar":
      return `esperar ${duracao(p.quantidade, p.unidade)}${p.guarda === "ainda_na_coluna" ? " (se ainda estiver na coluna)" : ""}`;
    case "criar_tarefa":
      return `criar tarefa para ${nomeDoDestinatario(p.para, nomes)}`;
    case "avisar_no_sino": {
      if (p.para.length === 1) return `avisar ${nomeDoDestinatario(p.para[0], nomes)} no sino`;
      return `avisar ${p.para.length || "as"} pessoas no sino`;
    }
    case "enviar_whatsapp":
      return "mandar WhatsApp ao lead";
    case "mover_lead":
      return `mover para ${p.etapa_id ? nomeDaEtapa(p.etapa_id, nomes) : "uma coluna"}`;
    case "trocar_responsavel":
      return p.para.tipo === "ninguem" ? "tirar o responsável" : `passar para ${nomeDoDestinatario(p.para, nomes)}`;
    case "webhook":
      return `mandar para ${hostDaUrl(p.url) ?? "outro sistema"}`;
    default:
      return "fazer algo";
  }
}

/** A frase inteira: gatilho → passos, separados por setas. */
export function fraseDaAutomacao(def: Definicao, nomes: NomesParaFrase = {}): string {
  const partes = [fraseDoGatilho(def.gatilho, nomes), ...def.passos.map((p) => fraseDoPasso(p, nomes))];
  return partes.join(" → ");
}

/** "Quando X" e "Faça Y" separados, para o cartão. */
export function quandoEFaca(def: Definicao, nomes: NomesParaFrase = {}): { quando: string; faca: string } {
  const quando = fraseDoGatilho(def.gatilho, nomes).replace(/^Quando /, "");
  const faca = def.passos.length ? def.passos.map((p) => fraseDoPasso(p, nomes)).join(" → ") : "nada ainda";
  return { quando, faca };
}
