// Limite de pedidos por chave (IP, e-mail) na memória do processo. Serve para /entrar e
// /convite, além do limite do próprio Supabase. Num só servidor é exato;
// com várias instâncias (Vercel) cada uma conta a sua parte — bom o bastante aqui.

export interface Limitador {
  /** Registra uma tentativa e diz se ela cabe na janela. */
  permitir(chave: string, agora?: number): { ok: boolean; restantes: number; retomaEmMs: number };
  /** Diz se a próxima tentativa caberia (e quando cabe), sem registrar nada. */
  consultar(chave: string, agora?: number): { ok: boolean; restantes: number; retomaEmMs: number };
  limpar(): void;
}

export function criarLimitador({ maximo, janelaMs }: { maximo: number; janelaMs: number }): Limitador {
  const tentativas = new Map<string, number[]>();
  let ultimaLimpeza = 0;

  function ativas(chave: string, agora: number): number[] {
    const lista = (tentativas.get(chave) ?? []).filter((t) => agora - t < janelaMs);
    if (lista.length) tentativas.set(chave, lista);
    else tentativas.delete(chave);
    return lista;
  }

  function varrer(agora: number) {
    if (agora - ultimaLimpeza < janelaMs) return;
    ultimaLimpeza = agora;
    for (const chave of [...tentativas.keys()]) ativas(chave, agora);
  }

  return {
    permitir(chave, agora = Date.now()) {
      varrer(agora);
      const lista = ativas(chave, agora);
      if (lista.length >= maximo) {
        return { ok: false, restantes: 0, retomaEmMs: Math.max(0, (lista[0] ?? agora) + janelaMs - agora) };
      }
      lista.push(agora);
      tentativas.set(chave, lista);
      return { ok: true, restantes: maximo - lista.length, retomaEmMs: 0 };
    },
    consultar(chave, agora = Date.now()) {
      const lista = ativas(chave, agora);
      if (lista.length >= maximo) {
        return { ok: false, restantes: 0, retomaEmMs: Math.max(0, (lista[0] ?? agora) + janelaMs - agora) };
      }
      return { ok: true, restantes: maximo - lista.length, retomaEmMs: 0 };
    },
    limpar() {
      tentativas.clear();
    },
  };
}

/** IP de quem pediu, atrás do proxy (x-forwarded-for) ou direto. */
export function ipDoPedido(cabecalhos: { get(nome: string): string | null }): string {
  const encadeado = cabecalhos.get("x-forwarded-for");
  if (encadeado) return encadeado.split(",")[0]?.trim() || "desconhecido";
  return cabecalhos.get("x-real-ip")?.trim() || "desconhecido";
}

// Instâncias compartilhadas pelo processo (módulo = singleton no servidor)
/** Pedidos de link de acesso: 20 por 10 min por IP (um IP é compartilhado; o freio de verdade é por e-mail). */
export const limiteDeEntrada = criarLimitador({ maximo: 20, janelaMs: 10 * 60_000 });
/** Link de acesso para o mesmo e-mail: 1 por minuto, o mesmo intervalo do Supabase. */
export const intervaloPorEmail = criarLimitador({ maximo: 1, janelaMs: 60_000 });
/** E no máximo 5 envios por hora para o mesmo e-mail. */
export const limiteDeEnviosPorEmail = criarLimitador({ maximo: 5, janelaMs: 60 * 60_000 });
/** Código de 6 dígitos: 10 tentativas por 15 min por e-mail. */
export const limiteDeCodigo = criarLimitador({ maximo: 10, janelaMs: 15 * 60_000 });
/** Código de 6 dígitos: 30 tentativas por 10 min por IP. */
export const limiteDeCodigoPorIp = criarLimitador({ maximo: 30, janelaMs: 10 * 60_000 });
/** Senha: 10 tentativas por 15 min por e-mail. */
export const limiteDeSenha = criarLimitador({ maximo: 10, janelaMs: 15 * 60_000 });
/** Senha: 40 tentativas por 15 min por IP. */
export const limiteDeSenhaPorIp = criarLimitador({ maximo: 40, janelaMs: 15 * 60_000 });
/** Aceitar convite (a única forma de criar conta): 10 por hora por IP. */
export const limiteDeCadastro = criarLimitador({ maximo: 10, janelaMs: 60 * 60_000 });
