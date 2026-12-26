import { criarClienteAbacatePay, type ClienteAbacatePay } from "./cliente";
import { criarClienteDeEnsaio } from "./ensaio";
import { modoDeEnsaio, variavel, type Env } from "./estado";

// Quem monta o cliente no servidor: ensaio (sem rede) quando ABACATEPAY_MODO=ensaio;
// real com a chave do usuário; null sem chave (a tela mostra como configurar).

export function origemDoSistema(env: Env = process.env): string {
  return (variavel("NEXT_PUBLIC_SITE_URL", env) ?? "http://localhost:3500").replace(/\/+$/, "");
}

export type ClienteConfigurado = { modo: "ensaio" | "real"; cliente: ClienteAbacatePay };

export function clienteAbacatePay(env: Env = process.env): ClienteConfigurado | null {
  if (modoDeEnsaio(env)) return { modo: "ensaio", cliente: criarClienteDeEnsaio({ origem: origemDoSistema(env) }) };
  const chave = variavel("ABACATEPAY_API_KEY", env);
  if (!chave) return null;
  return { modo: "real", cliente: criarClienteAbacatePay({ chave }) };
}

export const SEM_CHAVE =
  "Sem chave da AbacatePay. Cole a chave v2 em ABACATEPAY_API_KEY (Configurações › Pagamentos) ou ligue ABACATEPAY_MODO=ensaio para testar sem cobrar.";
