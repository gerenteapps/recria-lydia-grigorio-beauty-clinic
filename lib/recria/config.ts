import config from "@/recria.config.json";
import { ConfigDoSistemaSchema, type ConfigDoSistema, type ModuloId } from "./tipos";

// O recria.config.json entra no bundle por import estático: mudar o config é um commit e um
// deploy novo (é o desenho). Aqui ele é validado uma vez; qualquer campo fora do contrato
// derruba o build/boot com a mensagem do zod em vez de quebrar uma tela depois.

let valido: ConfigDoSistema | null = null;

export function lerConfig(): ConfigDoSistema {
  if (valido) return valido;
  const resultado = ConfigDoSistemaSchema.safeParse(config);
  if (!resultado.success) {
    const problemas = resultado.error.issues.map((i) => `${i.path.join(".") || "(raiz)"}: ${i.message}`).join("; ");
    throw new Error(`recria.config.json inválido: ${problemas}. Gere de novo pela Recr.ia ou rode npm run sincronizar.`);
  }
  valido = resultado.data;
  return valido;
}

/** O módulo está ligado neste sistema? (o CRM é sempre a base) */
export function moduloLigado(id: ModuloId): boolean {
  return lerConfig().modulos.includes(id);
}

export function nomeDoSistema(): string {
  return lerConfig().nome;
}

/** "dark" | "light" para o next-themes, a partir do tema_padrao do config. */
export function temaInicial(): "dark" | "light" {
  return lerConfig().tema.tema_padrao === "claro" ? "light" : "dark";
}
