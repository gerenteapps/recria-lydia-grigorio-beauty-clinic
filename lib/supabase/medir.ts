// Medição opcional das chamadas ao Supabase (só com SUPABASE_MEDIR=1 no ambiente, nunca por
// padrão): registra método, caminho e duração de cada pedido no console do servidor, para
// enxergar a cascata de idas ao banco de uma página. Sem a variável, devolve undefined e o
// cliente usa o fetch normal.
export function fetchMedido(rotulo: string): typeof fetch | undefined {
  if (process.env.SUPABASE_MEDIR !== "1") return undefined;
  return async (entrada, init) => {
    const inicio = performance.now();
    try {
      return await fetch(entrada, init);
    } finally {
      const bruto = typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
      let caminho = bruto;
      try {
        const u = new URL(bruto);
        caminho = u.pathname + u.search.slice(0, 80);
      } catch {
        // deixa como veio
      }
      console.log(`[supabase ${rotulo}] ${init?.method ?? "GET"} ${caminho} ${Math.round(performance.now() - inicio)}ms`);
    }
  };
}

/** Opções do cliente com o fetch medido quando a medição está ligada. */
export function opcoesDeFetch(rotulo: string): { global: { fetch: typeof fetch } } | Record<string, never> {
  const f = fetchMedido(rotulo);
  return f ? { global: { fetch: f } } : {};
}
