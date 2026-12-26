// COPIADO de packages/contratos (src/spec.ts e src/manifesto.ts); não edite.
// O template é autocontido: nada dos pacotes do monorepo nos imports. Quem muda o contrato muda lá
// (com registro em docs/DECISOES.md) e regrava esta cópia com `npm run sincronizar`.
import { z } from "zod";

// ===== Spec do sistema: o que o Studio produz e o gerador consome =====
export const MODULOS = ["crm", "agenda", "atividades", "automacoes", "assinaturas"] as const;
export type ModuloId = (typeof MODULOS)[number];

export const SEGMENTOS = ["servicos", "loja", "conteudo", "outro"] as const;
export const PARES_DE_FONTES = ["amplo", "editorial", "flex", "tecnico", "classico"] as const;
export const RAIOS = ["reto", "suave", "arredondado", "pilula"] as const;
export const PERIODICIDADES = ["mensal", "anual"] as const;

export const HEX = z.string().regex(/^#[0-9a-fA-F]{6}$/, "cor em hex de 6 dígitos");
export const ID_DE_FONTE = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "id de família em minúsculas com hífen").max(48);
export const FonteNomeadaSchema = z.object({ id: ID_DE_FONTE, nome: z.string().max(60) });

export const OfertaSchema = z.object({
  nome_do_plano: z.string().min(2).max(60),
  preco_centavos: z.number().int().min(100, "a AbacatePay aceita a partir de R$ 1,00"),
  periodicidade: z.enum(PERIODICIDADES),
  descricao_curta: z.string().max(200).optional(),
});
export type Oferta = z.infer<typeof OfertaSchema>;

// ===== recria.config.json: o que o template lê em runtime =====
export const TokensDerivadosSchema = z.object({
  primario: HEX,
  primario_hover: HEX,
  primario_brilho: HEX,
  primario_texto_claro: HEX, // texto de link/ícone sobre o fundo claro (≥ 4,5:1)
  primario_texto_escuro: HEX, // idem sobre o fundo escuro
  sobre_primario: HEX, // texto sobre o botão primário
  acento: HEX,
  raio_px: z.number().int(),
  densidade: z.enum(["compacta", "confortavel"]),
  par_de_fontes: z.enum(PARES_DE_FONTES),
  /** As famílias de fato usadas (do par ou da biblioteca), com nome legível. */
  fontes: z.object({ titulos: FonteNomeadaSchema, texto: FonteNomeadaSchema, mono: FonteNomeadaSchema.optional() }).optional(),
  tema_padrao: z.enum(["escuro", "claro"]),
});
export type TokensDerivados = z.infer<typeof TokensDerivadosSchema>;

export const ConfigDoSistemaSchema = z.object({
  versao: z.literal(1),
  nome: z.string(),
  slug: z.string(),
  segmento: z.enum(SEGMENTOS),
  modulos: z.array(z.enum(MODULOS)),
  oferta: OfertaSchema.nullable(),
  tema: TokensDerivadosSchema,
  logo: z.object({
    modo: z.enum(["texto", "arquivo"]),
    texto: z.string().optional(),
    caminho: z.string().optional(), // versão dia
    caminho_escuro: z.string().optional(), // versão noite
    caminho_simbolo: z.string().optional(), // símbolo quadrado (menu recolhido)
    caminho_email: z.string().optional(), // PNG para e-mail
    sem_escuro: z.enum(["placa", "branca"]).optional(),
    nome_na_logo: z.boolean().optional(),
  }),
  versao_do_template: z.string(),
  gerado_em: z.string(),
});
export type ConfigDoSistema = z.infer<typeof ConfigDoSistemaSchema>;

// ===== Manifesto do módulo (src/manifesto.ts) =====
export type Papel = "admin" | "membro";

export interface ItemDeMenu {
  rotulo: string;
  href: string;
  icone: string; // nome do ícone lucide em kebab-case
  papeis?: Papel[];
}

export interface Kpi {
  id: string;
  rotulo: string;
  valor: string;
  variacao?: string;
  href?: string;
}

/** Contexto mínimo para um módulo calcular seus KPIs do Início (o template tem um espelho local deste tipo). */
export interface ContextoDeKpis {
  empresaId: string;
  usuarioId: string;
  agora: Date;
  /** Cliente Supabase já autenticado (tipo deixado aberto para o template não depender do pacote). */
  supabase: unknown;
}

export interface ManifestoDoModulo {
  id: ModuloId;
  nome: string;
  descricao: string; // uma frase, pt-BR
  icone: string;
  rota_base: `/${string}`;
  ordem: number;
  itens_de_menu: ItemDeMenu[];
  permissoes: Record<string, Papel[]>; // "crm.lead.escrever": ["admin","membro"]
  depende_de: ModuloId[];
  migrations: string[]; // nomes dos arquivos em supabase/migrations
  tarefas?: { rota: `/api/tarefas/${string}`; cron: string; descricao: string }[];
  /** KPIs que o módulo entrega para o Início (D-013). */
  kpis?: (ctx: ContextoDeKpis) => Promise<Kpi[]>;
}
