// A mensagem como o card do lead lê (0010 + o autor_id para o nome de quem respondeu pelo CRM).
export interface MensagemDoCard {
  id: string;
  direcao: "entrada" | "saida";
  autor: string;
  autor_id: string | null;
  tipo: string;
  texto: string | null;
  midia_nome: string | null;
  midia_status: string;
  status: string;
  erro: string | null;
  criado_em: string;
  enviada_em: string | null;
}

export const COLUNAS_DA_MENSAGEM = "id, direcao, autor, autor_id, tipo, texto, midia_nome, midia_status, status, erro, criado_em, enviada_em";

/** O que se pode mandar pelo clipe (o servidor confere de novo, modulos/crm/conversa.ts). */
export const ARQUIVOS_ACEITOS = "image/jpeg,image/png,image/webp,video/mp4,application/pdf,audio/mpeg,audio/ogg,audio/mp4";

export type AbaDoPainel = "notas" | "perfil" | "ia" | "historico";
