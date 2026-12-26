-- =============================================================================
-- 0001_base.sql · reCRIA · base do sistema gerado: empresa, usuário, convite, notificação
-- Tudo no schema public. Postgres 15+. Nomes em pt-BR, snake_case, singular.
-- Aplicada pelo Studio (POST /v1/projects/{ref}/database/migrations) e provada no PGlite
-- (supabase/testes/rodar.mjs). Uma transação só.
--
-- Regras:
--  · toda tabela de negócio tem empresa_id e segue o PADRÃO DE RLS (comentário abaixo);
--  · funções security definer sempre com `set search_path = public, pg_temp` e
--    `revoke execute … from public, anon`;
--  · o 1º usuário do sistema vira admin da empresa (cria a empresa, ou assume a empresa
--    semeada sem dono); os seguintes só entram com convite pendente para o e-mail.
--
-- PADRÃO DE RLS (copie para cada tabela nova):
--   alter table <t> enable row level security;
--   revoke all on <t> from anon, authenticated;
--   grant select, insert, update on <t> to authenticated;          -- delete só por policy de admin
--   create policy <t>_empresa on <t> for all to authenticated
--     using (empresa_id = fn_empresa_atual()) with check (empresa_id = fn_empresa_atual());
-- Colunas de sistema (papel, status de sistema…) ficam sem grant de update: só por RPC.
-- =============================================================================

create extension if not exists pgcrypto;   -- gen_random_uuid(), digest()

-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------
create type papel_usuario as enum ('admin', 'membro');

-- -----------------------------------------------------------------------------
-- Utilitários
-- -----------------------------------------------------------------------------
create or replace function fn_tocar_atualizado_em() returns trigger
language plpgsql as $$
begin
  new.atualizado_em := now();
  return new;
end $$;
comment on function fn_tocar_atualizado_em() is 'Gatilho: carimba atualizado_em em todo update.';

-- "Clínica Bem Viver" → "clinica-bem-viver"
create or replace function fn_slug(p_texto text) returns text
language sql immutable as $$
  select coalesce(
    nullif(trim(both '-' from regexp_replace(
      lower(translate(coalesce(p_texto, ''), 'áàâãäåéèêëíìîïóòôõöúùûüçñýÿ', 'aaaaaaeeeeiiiiooooouuuucnyy')),
      '[^a-z0-9]+', '-', 'g')), ''),
    'empresa');
$$;
comment on function fn_slug(text) is 'Slug simples em minúsculas, sem acentos; vazio vira "empresa".';

-- =============================================================================
-- EMPRESA · uma por sistema gerado (o modelo aguenta várias; o cadastro só cria uma)
-- =============================================================================
create table empresa (
  id             uuid primary key default gen_random_uuid(),
  nome           text not null check (char_length(nome) between 1 and 80),
  slug           text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  dono_id        uuid references auth.users(id) on delete set null,
  logo_url       text,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);
comment on table empresa is 'A empresa dona do sistema. O 1º usuário cria (ou assume a semeada) e vira dono/admin.';
create trigger trg_empresa_atualizado before update on empresa for each row execute function fn_tocar_atualizado_em();

-- =============================================================================
-- USUÁRIO · espelho de auth.users dentro da empresa
-- =============================================================================
create table usuario (
  id             uuid primary key references auth.users(id) on delete cascade,
  empresa_id     uuid not null references empresa(id) on delete cascade,
  nome           text not null check (char_length(nome) between 1 and 80),
  email          text not null,
  avatar_url     text,
  papel          papel_usuario not null default 'membro',
  ativo          boolean not null default true,
  ultimo_login_em timestamptz,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  unique (id, empresa_id)
);
comment on table usuario is 'Pessoa com login na empresa. admin gerencia equipe e configurações; membro usa os módulos.';
create unique index ux_usuario_email on usuario (lower(email));
create index ix_usuario_empresa on usuario (empresa_id);
create trigger trg_usuario_atualizado before update on usuario for each row execute function fn_tocar_atualizado_em();

-- =============================================================================
-- CONVITE · entrada de quem não é o 1º usuário
-- =============================================================================
create table convite (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references empresa(id) on delete cascade,
  email         text not null check (email ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$'),
  papel         papel_usuario not null default 'membro',
  token_hash    text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),   -- sha256 do token do link
  expira_em     timestamptz not null default now() + interval '7 days',
  aceito_em     timestamptz,
  aceito_por    uuid references auth.users(id) on delete set null,
  cancelado_em  timestamptz,
  criado_por    uuid references usuario(id) on delete set null,
  criado_em     timestamptz not null default now()
);
comment on table convite is 'Convite por e-mail: o token inteiro só aparece no link; aqui fica o sha256. Vale 7 dias.';
create index ix_convite_empresa on convite (empresa_id, criado_em desc);
create index ix_convite_email_pendente on convite (lower(email)) where aceito_em is null and cancelado_em is null;

create or replace function fn_convite_normalizar() returns trigger
language plpgsql as $$
begin
  new.email := lower(trim(new.email));
  return new;
end $$;
create trigger trg_convite_normalizar before insert or update of email on convite for each row execute function fn_convite_normalizar();

-- =============================================================================
-- NOTIFICAÇÃO · o "sino" (lembretes da agenda, avisos das automações)
-- =============================================================================
create table notificacao (
  id          bigint generated always as identity primary key,
  empresa_id  uuid not null references empresa(id) on delete cascade,
  usuario_id  uuid not null references usuario(id) on delete cascade,
  tipo        text not null check (char_length(tipo) between 1 and 40),
  titulo      text not null check (char_length(titulo) between 1 and 140),
  corpo       text check (corpo is null or char_length(corpo) <= 2000),
  link        text check (link is null or (link ~ '^/' and link !~ '^//' and char_length(link) <= 300)),
  lida_em     timestamptz,
  criado_em   timestamptz not null default now()
);
comment on table notificacao is 'Aviso para uma pessoa da empresa. Gravada pelo servidor (chave secreta) ou por RPC; a pessoa só lê e marca como lida.';
create index ix_notificacao_usuario on notificacao (usuario_id, criado_em desc);
create index ix_notificacao_nao_lida on notificacao (usuario_id) where lida_em is null;

-- =============================================================================
-- Funções de política (security definer: leem usuario sem passar pela RLS)
-- =============================================================================
create or replace function fn_empresa_atual() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select u.empresa_id from usuario u where u.id = auth.uid() and u.ativo;
$$;
comment on function fn_empresa_atual() is 'Empresa do usuário logado e ativo; null sem login ou desativado.';

create or replace function fn_eh_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select u.papel = 'admin' from usuario u where u.id = auth.uid() and u.ativo), false);
$$;
comment on function fn_eh_admin() is 'Verdadeiro se o usuário logado é admin ativo da sua empresa.';

-- =============================================================================
-- Semente da empresa nova · chamada pelo gatilho do 1º usuário e pelo seed de demonstração
-- Cria o funil "Comercial" (Novo → Contato → Proposta → Ganho → Perdido). As tabelas dos
-- outros módulos (0003 regra_agenda, 0005 automacao_controle) podem ainda não existir em quem
-- aplicou só a base: só mexe nelas se existirem (to_regclass / to_regprocedure).
-- =============================================================================
create or replace function fn_semear_empresa(p_empresa_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_funil_id uuid;
begin
  -- CRM (0002): funil padrão com as 5 etapas
  if to_regclass('public.funil') is not null and to_regclass('public.etapa') is not null then
    if not exists (select 1 from funil f where f.empresa_id = p_empresa_id) then
      insert into funil (empresa_id, nome, padrao, posicao)
      values (p_empresa_id, 'Comercial', true, 0)
      returning id into v_funil_id;
      insert into etapa (empresa_id, funil_id, nome, posicao, tipo) values
        (p_empresa_id, v_funil_id, 'Novo',     1, 'normal'),
        (p_empresa_id, v_funil_id, 'Contato',  2, 'normal'),
        (p_empresa_id, v_funil_id, 'Proposta', 3, 'normal'),
        (p_empresa_id, v_funil_id, 'Ganho',    4, 'ganho'),
        (p_empresa_id, v_funil_id, 'Perdido',  5, 'perdido');
    end if;
  end if;

  -- Agenda (0003): regra de horário padrão, de preferência pela função da própria migration
  begin
    if to_regprocedure('public.fn_semear_regra_agenda(uuid)') is not null then
      execute 'select public.fn_semear_regra_agenda($1)' using p_empresa_id;
    elsif to_regclass('public.regra_agenda') is not null then
      execute 'insert into public.regra_agenda (empresa_id) select $1 where not exists (select 1 from public.regra_agenda where empresa_id = $1)' using p_empresa_id;
    end if;
  exception when others then
    raise notice 'regra_agenda não semeada: %', sqlerrm;
  end;

  -- Automações (0005): controle em modo simulação (uma linha por empresa ou uma só, conforme a 0005)
  begin
    if to_regclass('public.automacao_controle') is not null then
      if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'automacao_controle' and column_name = 'empresa_id') then
        execute 'insert into public.automacao_controle (empresa_id) select $1 where not exists (select 1 from public.automacao_controle where empresa_id = $1)' using p_empresa_id;
      else
        execute 'insert into public.automacao_controle default values on conflict do nothing';
      end if;
    end if;
  exception when others then
    raise notice 'automacao_controle não semeado: %', sqlerrm;
  end;
end $$;
comment on function fn_semear_empresa(uuid) is 'Cria o funil Comercial (e, se existirem, regra de agenda e controle das automações) da empresa.';

-- =============================================================================
-- Gatilhos em auth.users
-- =============================================================================
create or replace function fn_novo_usuario_auth() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_email      text := lower(trim(coalesce(new.email, '')));
  v_nome       text := left(coalesce(nullif(trim(new.raw_user_meta_data->>'nome'), ''), split_part(coalesce(new.email, 'pessoa'), '@', 1)), 80);
  v_convite    convite%rowtype;
  v_empresa_id uuid;
  v_papel      papel_usuario := 'admin';
  v_nome_empresa text;
  v_slug       text;
begin
  -- Cadastros simultâneos: só um pode ser "o primeiro"
  perform pg_advisory_xact_lock(hashtext('recria.fn_novo_usuario_auth'));

  select * into v_convite
    from convite c
   where lower(c.email) = v_email
     and c.aceito_em is null and c.cancelado_em is null and c.expira_em > now()
   order by c.criado_em desc
   limit 1;

  if found then
    v_empresa_id := v_convite.empresa_id;
    v_papel := v_convite.papel;
    update convite set aceito_em = now(), aceito_por = new.id where id = v_convite.id;
  elsif not exists (select 1 from usuario) then
    -- 1º usuário do sistema: assume a empresa semeada sem dono (demo) ou cria a sua
    select e.id into v_empresa_id from empresa e order by e.criado_em limit 1;
    if v_empresa_id is null then
      v_nome_empresa := left(coalesce(nullif(trim(new.raw_user_meta_data->>'empresa_nome'), ''), 'Minha empresa'), 80);
      v_slug := left(fn_slug(v_nome_empresa), 60);
      if exists (select 1 from empresa where slug = v_slug) then
        v_slug := v_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
      end if;
      insert into empresa (nome, slug) values (v_nome_empresa, v_slug) returning id into v_empresa_id;
      perform fn_semear_empresa(v_empresa_id);
    end if;
  else
    raise exception 'cadastro só por convite'
      using errcode = 'P0001', hint = 'Peça um convite a quem administra o sistema.';
  end if;

  insert into usuario (id, empresa_id, nome, email, papel)
  values (new.id, v_empresa_id, v_nome, coalesce(new.email, v_email), v_papel)
  on conflict (id) do update set email = excluded.email;

  update empresa set dono_id = new.id where id = v_empresa_id and dono_id is null;
  return new;
end $$;
comment on function fn_novo_usuario_auth() is 'Gatilho de auth.users (insert): 1º usuário vira admin (cria/assume a empresa); depois só com convite pendente.';

create or replace function fn_sincronizar_usuario_auth() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update usuario
     set email           = coalesce(new.email, email),
         ultimo_login_em = new.last_sign_in_at
   where id = new.id;
  return new;
end $$;
comment on function fn_sincronizar_usuario_auth() is 'Gatilho de auth.users (update): mantém usuario.email e ultimo_login_em em dia.';

create trigger trg_auth_usuario_criado
  after insert on auth.users
  for each row execute function fn_novo_usuario_auth();

create trigger trg_auth_usuario_atualizado
  after update of email, last_sign_in_at on auth.users
  for each row execute function fn_sincronizar_usuario_auth();

-- =============================================================================
-- RPCs da equipe (admin): papel e ativação não têm grant de update para authenticated
-- =============================================================================
create or replace function mudar_papel(p_usuario_id uuid, p_papel papel_usuario) returns usuario
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v usuario%rowtype;
begin
  if not fn_eh_admin() then
    raise exception 'só admin muda papel' using errcode = '42501';
  end if;
  select * into v from usuario where id = p_usuario_id and empresa_id = fn_empresa_atual();
  if not found then
    raise exception 'usuário não encontrado' using errcode = 'P0002';
  end if;
  if v.papel = 'admin' and p_papel <> 'admin'
     and (select count(*) from usuario where empresa_id = v.empresa_id and papel = 'admin' and ativo) <= 1 then
    raise exception 'a empresa precisa de pelo menos um admin' using errcode = 'P0001';
  end if;
  update usuario set papel = p_papel where id = p_usuario_id returning * into v;
  return v;
end $$;
comment on function mudar_papel(uuid, papel_usuario) is 'RPC (admin): troca o papel de alguém da empresa; nunca deixa a empresa sem admin.';

create or replace function ativar_usuario(p_usuario_id uuid, p_ativo boolean) returns usuario
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v usuario%rowtype;
begin
  if not fn_eh_admin() then
    raise exception 'só admin ativa ou desativa' using errcode = '42501';
  end if;
  if p_usuario_id = auth.uid() and not p_ativo then
    raise exception 'você não pode desativar a si mesmo' using errcode = 'P0001';
  end if;
  select * into v from usuario where id = p_usuario_id and empresa_id = fn_empresa_atual();
  if not found then
    raise exception 'usuário não encontrado' using errcode = 'P0002';
  end if;
  update usuario set ativo = p_ativo where id = p_usuario_id returning * into v;
  return v;
end $$;
comment on function ativar_usuario(uuid, boolean) is 'RPC (admin): desativa (ou reativa) alguém da empresa sem apagar o histórico.';

-- Marca como lidas as notificações da própria pessoa (todas, ou as ids passadas)
create or replace function marcar_notificacoes_lidas(p_ids bigint[] default null) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_n integer;
begin
  update notificacao
     set lida_em = now()
   where usuario_id = auth.uid() and lida_em is null
     and (p_ids is null or id = any (p_ids));
  get diagnostics v_n = row_count;
  return v_n;
end $$;
comment on function marcar_notificacoes_lidas(bigint[]) is 'RPC: marca as próprias notificações como lidas; devolve quantas.';

-- =============================================================================
-- Execução: nada para public e anon; authenticated só o que a tela chama
-- =============================================================================
revoke execute on function fn_tocar_atualizado_em()               from public, anon, authenticated;
revoke execute on function fn_slug(text)                          from public, anon;
revoke execute on function fn_convite_normalizar()                from public, anon, authenticated;
revoke execute on function fn_semear_empresa(uuid)                from public, anon, authenticated;
revoke execute on function fn_novo_usuario_auth()                 from public, anon, authenticated;
revoke execute on function fn_sincronizar_usuario_auth()          from public, anon, authenticated;
revoke execute on function fn_empresa_atual()                     from public, anon;
revoke execute on function fn_eh_admin()                          from public, anon;
revoke execute on function mudar_papel(uuid, papel_usuario)       from public, anon;
revoke execute on function ativar_usuario(uuid, boolean)          from public, anon;
revoke execute on function marcar_notificacoes_lidas(bigint[])    from public, anon;
grant  execute on function fn_slug(text)                          to authenticated;
grant  execute on function fn_empresa_atual()                     to authenticated;
grant  execute on function fn_eh_admin()                          to authenticated;
grant  execute on function mudar_papel(uuid, papel_usuario)       to authenticated;
grant  execute on function ativar_usuario(uuid, boolean)          to authenticated;
grant  execute on function marcar_notificacoes_lidas(bigint[])    to authenticated;

-- No Supabase, quem insere em auth.users é o papel supabase_auth_admin. Os gatilhos rodam
-- como definer, mas o execute foi revogado de public acima; devolve só a ele.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant execute on function fn_novo_usuario_auth()        to supabase_auth_admin;
    grant execute on function fn_sincronizar_usuario_auth() to supabase_auth_admin;
  end if;
end $$;

-- =============================================================================
-- Grants (o Supabase dá "all" a anon, authenticated e service_role por padrão)
-- =============================================================================
revoke all on empresa, usuario, convite, notificacao from anon, authenticated;
revoke all on sequence notificacao_id_seq from anon, authenticated;

-- empresa: todos da empresa leem; só admin edita nome e logo (dono_id é de sistema)
grant select on empresa to authenticated;
grant update (nome, logo_url) on empresa to authenticated;

-- usuario: todos da empresa leem (lista de responsáveis); cada um edita só nome e avatar da própria linha
grant select on usuario to authenticated;
grant update (nome, avatar_url) on usuario to authenticated;

-- convite: só admin (por policy) cria, lê, cancela
grant select, insert, update, delete on convite to authenticated;

-- notificacao: a pessoa lê as suas e marca como lida (a RPC também serve)
grant select on notificacao to authenticated;
grant update (lida_em) on notificacao to authenticated;

-- =============================================================================
-- RLS
-- =============================================================================
alter table empresa     enable row level security;
alter table usuario     enable row level security;
alter table convite     enable row level security;
alter table notificacao enable row level security;

create policy empresa_ler on empresa for select to authenticated
  using (id = fn_empresa_atual());
create policy empresa_editar_admin on empresa for update to authenticated
  using (id = fn_empresa_atual() and fn_eh_admin())
  with check (id = fn_empresa_atual());

create policy usuario_ler_empresa on usuario for select to authenticated
  using (empresa_id = fn_empresa_atual());
create policy usuario_ler_proprio on usuario for select to authenticated
  using (id = (select auth.uid()));   -- mesmo desativado: a tela explica em vez de entrar em loop
create policy usuario_editar_proprio on usuario for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy convite_admin on convite for all to authenticated
  using (empresa_id = fn_empresa_atual() and fn_eh_admin())
  with check (empresa_id = fn_empresa_atual() and fn_eh_admin());

create policy notificacao_propria on notificacao for select to authenticated
  using (usuario_id = (select auth.uid()));
create policy notificacao_marcar_lida on notificacao for update to authenticated
  using (usuario_id = (select auth.uid()))
  with check (usuario_id = (select auth.uid()));

-- Padrões de coluna que dispensam a tela de mandar empresa_id/criado_por
alter table convite alter column empresa_id set default fn_empresa_atual();
alter table convite alter column criado_por set default auth.uid();
