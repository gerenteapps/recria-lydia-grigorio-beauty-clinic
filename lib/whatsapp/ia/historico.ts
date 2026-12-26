import type Anthropic from "@anthropic-ai/sdk";

// A conversa do banco no formato da API: entrada = user, saída (equipe, IA, automação, celular) =
// assistant; seguidas do mesmo lado viram uma mensagem só; começa sempre por user. Áudio e mídia
// viram uma nota entre colchetes (a IA não ouve áudio: pede para escrever).

export interface MensagemDoHistorico {
  direcao: "entrada" | "saida";
  tipo: string;
  texto: string | null;
  midia_nome: string | null;
  status: string;
}

export function textoParaAIa(m: MensagemDoHistorico): string | null {
  const texto = m.texto?.trim() ?? "";
  switch (m.tipo) {
    case "audio":
      return m.direcao === "entrada" ? "[A pessoa mandou um áudio. Você não consegue ouvir áudios: peça, com gentileza, para escrever.]" : "[Áudio enviado pela equipe]";
    case "imagem":
      return `[Imagem]${texto ? ` ${texto}` : ""}`;
    case "video":
      return `[Vídeo]${texto ? ` ${texto}` : ""}`;
    case "documento":
      return `[Documento${m.midia_nome ? `: ${m.midia_nome}` : ""}]${texto ? ` ${texto}` : ""}`;
    case "figurinha":
      return "[Figurinha]";
    default:
      return texto || null;
  }
}

export function montarHistorico(linhas: MensagemDoHistorico[], limite = 30): Anthropic.MessageParam[] {
  const saida: { role: "user" | "assistant"; partes: string[] }[] = [];
  for (const m of linhas.slice(-limite)) {
    if (m.direcao === "saida" && m.status === "erro") continue; // não chegou ao lead
    const texto = textoParaAIa(m);
    if (!texto) continue;
    const role = m.direcao === "entrada" ? "user" : "assistant";
    const ultima = saida[saida.length - 1];
    if (ultima && ultima.role === role) ultima.partes.push(texto);
    else saida.push({ role, partes: [texto] });
  }
  while (saida.length && saida[0]!.role === "assistant") saida.shift();
  return saida.map((m) => ({ role: m.role, content: m.partes.join("\n") }));
}

/** A resposta em balões: separados por linha em branco, no máximo 3, cada um até 1.000 letras. */
export function emBaloes(texto: string): string[] {
  return texto
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean)
    .slice(0, 3)
    .map((b) => b.slice(0, 1000));
}
