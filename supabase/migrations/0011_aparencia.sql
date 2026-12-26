-- =============================================================================
-- 0011_aparencia.sql · Sistema gerado · a aparência ao vivo (T10 da VSL, 09/12/2026)
-- Hoje o tema entra no build (app/tema.css): trocar a cor era commit e deploy (47 a 58 s). Esta linha
-- guarda as variáveis de cor, cantos, espaçamento e sombra que o Studio grava direto (pela Management
-- API, com a chave da Supabase do criador) quando a mudança é só disso; o layout lê a linha a cada
-- página e aplica por cima do tema.css, com os nomes numa lista fechada e os valores validados
-- (lib/recria/aparencia.ts). As fontes continuam no deploy (são arquivos). Linha única; todo mundo lê
-- (a tela de entrar também pinta com ela); ninguém do app grava: só a chave de serviço.
-- =============================================================================

create table if not exists aparencia (
  id               boolean primary key default true check (id),
  -- { "--primario": "#1d4ed8", "--raio": "12px", … }: as variáveis do modo claro (e as fixas)
  variaveis_claro  jsonb not null default '{}'::jsonb check (jsonb_typeof(variaveis_claro) = 'object'),
  -- as do modo escuro que mudam por modo (texto primário, fundos, linhas, sombras)
  variaveis_escuro jsonb not null default '{}'::jsonb check (jsonb_typeof(variaveis_escuro) = 'object'),
  tema_padrao      text check (tema_padrao in ('claro', 'escuro')),
  atualizado_em    timestamptz not null default now()
);
comment on table aparencia is 'Aparência ao vivo (T10): variáveis de cor, cantos e sombra que o Studio grava e o layout aplica por cima do tema.css, sem deploy. Linha única; só a chave de serviço grava.';

alter table aparencia enable row level security;
drop policy if exists aparencia_ler on aparencia;
create policy aparencia_ler on aparencia for select to anon, authenticated using (true);
revoke all on aparencia from anon, authenticated;
grant select on aparencia to anon, authenticated;
