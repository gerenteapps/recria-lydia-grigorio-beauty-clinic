-- =============================================================================
-- shim-supabase.sql · Imita, num Postgres puro (PGlite), o que o Supabase já tem:
-- schema auth com a tabela users e as funções auth.uid()/auth.role(), os papéis
-- anon/authenticated/service_role/supabase_auth_admin e os privilégios padrão do
-- schema public (é por causa deles que as migrations precisam revogar). Só para os testes.
-- =============================================================================

create schema if not exists auth;

create table if not exists auth.users (
  id                  uuid primary key,
  email               text,
  raw_user_meta_data  jsonb default '{}'::jsonb,
  raw_app_meta_data   jsonb default '{}'::jsonb,   -- só a chave secreta grava (convite_id: 0008)
  encrypted_password  text,
  last_sign_in_at     timestamptz,
  created_at          timestamptz default now()
);

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    create role supabase_auth_admin nologin noinherit;
  end if;
  -- Para o usuário dos testes poder "set role"
  execute format('grant anon, authenticated, service_role, supabase_auth_admin to %I', current_user);
end $$;

-- auth.uid() e auth.role() como no Supabase: lêem o JWT posto em request.jwt.claims
create or replace function auth.uid() returns uuid
language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;

create or replace function auth.role() returns text
language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
  )::text
$$;

grant usage on schema auth to anon, authenticated, service_role, supabase_auth_admin;
grant execute on function auth.uid() to anon, authenticated, service_role, supabase_auth_admin;
grant execute on function auth.role() to anon, authenticated, service_role, supabase_auth_admin;

grant usage on schema public to anon, authenticated, service_role, supabase_auth_admin;
alter default privileges in schema public grant all on tables    to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
