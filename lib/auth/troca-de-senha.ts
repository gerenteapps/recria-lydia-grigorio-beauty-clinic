// Troca obrigatória da senha temporária (a que a Administração ou a publicação entregou). Quem tem a
// marca só abre Minha conta até criar a própria senha. A marca mora em `usuario.senha_temporaria`
// (a fonte), e um gatilho da 0009 a copia para `app_metadata.senha_temporaria` em auth.users, que
// vai no JWT: assim o proxy decide sem ir ao banco. Não decidir isso num layout: um redirect() de
// layout numa navegação do cliente fica no cache do roteador e vira laço (visto em 08/12/2026).
// Puro: o proxy (edge) e os testes importam daqui.

export const CAMINHO_DA_TROCA_DE_SENHA = "/configuracoes/conta";
export const URL_DA_TROCA_DE_SENHA = `${CAMINHO_DA_TROCA_DE_SENHA}?redefinir=1&primeiro=1`;

/** A sessão está marcada para trocar a senha? (claims do JWT: `app_metadata.senha_temporaria`). */
export function pedeTrocaDeSenha(claims: { app_metadata?: unknown } | null | undefined): boolean {
  const app = claims?.app_metadata;
  return Boolean(app && typeof app === "object" && (app as Record<string, unknown>).senha_temporaria === true);
}

/** Com a marca, o que ainda abre: Minha conta e as rotas de sessão (/auth/*, como o Sair). */
export function liberadoNaTroca(caminho: string): boolean {
  return caminho === CAMINHO_DA_TROCA_DE_SENHA || caminho.startsWith(`${CAMINHO_DA_TROCA_DE_SENHA}/`) || caminho.startsWith("/auth/");
}
