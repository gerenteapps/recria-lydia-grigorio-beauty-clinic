// Leitura das variáveis do Supabase com os nomes novos (publishable/secret) primeiro e os
// antigos (anon/service_role) como fallback. Recusa os valores do .env.example.
const EXEMPLO = /SEU-PROJETO|COLE-A-CHAVE|SEU-DOMINIO|exemplo-de-teste|_de_teste$/i;

function obrigatoria(nome: string, valor: string | undefined): string {
  if (!valor || EXEMPLO.test(valor)) {
    throw new Error(`Falta a variável de ambiente ${nome} (veja .env.example).`);
  }
  return valor;
}

export function urlSupabase(): string {
  return obrigatoria("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL);
}

export function chavePublicaSupabase(): string {
  return obrigatoria(
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

export function chaveSecretaSupabase(): string {
  return obrigatoria(
    "SUPABASE_SECRET_KEY",
    process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
}

/** Tem chave secreta de verdade no ambiente (sem lançar)? Para telas de estado. */
export function temChaveSecreta(): boolean {
  const v = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  return Boolean(v && !EXEMPLO.test(v));
}
