-- =============================================================================
-- 0008_entrada_so_por_convite.sql · reCRIA · entrada só por convite (docs/SEGURANCA.md, C1 e A2)
-- e as guardas de empresa da agenda (B1 e B2).
--
-- Antes (0001): o 1º cadastro virava admin e dono da empresa, e os outros entravam por um convite
-- casado só pelo e-mail, no INSERT em auth.users, antes de qualquer confirmação. Quem chegasse
-- primeiro ao POST /auth/v1/signup tomava o sistema recém-publicado (C1) ou consumia o convite de
-- outra pessoa sabendo o e-mail dela (A2).
--
-- Agora: só entra quem traz raw_app_meta_data.convite_id, que o cadastro público não consegue
-- gravar (app_metadata só sai com a chave secreta: aceitarConvite, a publicação, os scripts). O
-- convite precisa estar pendente, não cancelado, não vencido e ser do mesmo e-mail. Ele vira
-- aceito, o usuário entra com o papel do convite e dono_id só é preenchido quando o convite é de
-- admin e a empresa ainda não tem dono. Não há mais "primeiro cadastro" nem empresa criada aqui: a
-- empresa nasce na publicação (ou no seed) e o dono entra pelo convite de admin.
--
-- Por que um gatilho ADIADO que relê a linha: no admin.createUser o GoTrue faz o INSERT em
-- auth.users com app_metadata = {provider, providers} e só depois, na mesma transação, um UPDATE
-- com o app_metadata pedido (supabase/auth, internal/api/admin.go: tx.Create(user) …
-- user.UpdateAppMetaData(tx, params.AppMetaData)). Um gatilho AFTER INSERT comum veria a linha sem
-- convite_id e recusaria todo convite. O gatilho de restrição "deferrable initially deferred" roda
-- no COMMIT e lê o estado final da linha.
--
-- Por que o gatilho antigo fica (desligado): no Supabase quem aplica as migrations é o papel
-- postgres, que tem o privilégio TRIGGER em auth.users mas não é dono da tabela (o dono é
-- supabase_auth_admin). DROP TRIGGER exige o dono; CREATE OR REPLACE TRIGGER, não. Então o
-- trg_auth_usuario_criado da 0001 vira "when (false)" e o novo tem outro nome.
--
-- A 0001 e a 0003 ficam como estão (migration aplicada não muda); esta substitui as funções.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Entrada: só com convite_id no app_metadata (C1, A2)
-- -----------------------------------------------------------------------------
create or replace function fn_novo_usuario_auth() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_linha   record;
  v_email   text;
  v_nome    text;
  v_conv_id uuid;
  v_conv    convite%rowtype;
begin
  -- Estado final da linha: o GoTrue grava o app_metadata num UPDATE depois do INSERT
  select u.email, u.raw_app_meta_data, u.raw_user_meta_data
    into v_linha
    from auth.users u
   where u.id = new.id;
  if not found then
    return null;   -- criada e apagada na mesma transação
  end if;

  v_email := lower(trim(coalesce(v_linha.email, '')));
  v_nome  := left(coalesce(nullif(trim(v_linha.raw_user_meta_data->>'nome'), ''), split_part(coalesce(v_linha.email, 'pessoa'), '@', 1)), 80);

  begin
    v_conv_id := nullif(trim(v_linha.raw_app_meta_data->>'convite_id'), '')::uuid;
  exception when others then
    v_conv_id := null;   -- convite_id que não é uuid
  end;
  if v_conv_id is null then
    raise exception 'cadastro só por convite'
      using errcode = 'P0001', hint = 'Peça o link de convite a quem administra o sistema.';
  end if;

  select * into v_conv
    from convite c
   where c.id = v_conv_id
     and lower(c.email) = v_email
     and c.aceito_em is null and c.cancelado_em is null and c.expira_em > now()
   for update;
  if not found then
    raise exception 'convite inválido ou vencido'
      using errcode = 'P0001', hint = 'Peça um convite novo a quem administra o sistema.';
  end if;

  update convite set aceito_em = now(), aceito_por = new.id where id = v_conv.id;

  insert into usuario (id, empresa_id, nome, email, papel)
  values (new.id, v_conv.empresa_id, v_nome, coalesce(v_linha.email, v_email), v_conv.papel)
  on conflict (id) do update set email = excluded.email;

  if v_conv.papel = 'admin' then
    update empresa set dono_id = new.id where id = v_conv.empresa_id and dono_id is null;
  end if;
  return null;
end $$;
comment on function fn_novo_usuario_auth() is 'Gatilho adiado de auth.users (trg_auth_usuario_convite, roda no COMMIT): só entra quem traz app_metadata.convite_id de um convite pendente do mesmo e-mail; papel do convite; dono só para convite de admin em empresa sem dono.';

-- No COMMIT, depois do UPDATE do app_metadata
create constraint trigger trg_auth_usuario_convite
  after insert on auth.users
  deferrable initially deferred
  for each row execute function fn_novo_usuario_auth();

-- O gatilho imediato da 0001 sai de cena sem DROP (ver o cabeçalho)
create or replace trigger trg_auth_usuario_criado
  after insert on auth.users
  for each row when (false) execute function fn_novo_usuario_auth();

revoke execute on function fn_novo_usuario_auth() from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant execute on function fn_novo_usuario_auth() to supabase_auth_admin;
  end if;
end $$;

comment on table empresa is 'A empresa dona do sistema. Nasce na publicação (ou no seed); o dono entra por um convite de admin.';
comment on table convite is 'Convite por e-mail: o token inteiro só aparece no link; aqui fica o sha256. Vale 7 dias. É a única porta de entrada (0008).';

-- -----------------------------------------------------------------------------
-- B1 · regra padrão da agenda: com sessão, só a da própria empresa
-- -----------------------------------------------------------------------------
create or replace function fn_semear_regra_agenda(p_empresa_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- Sem sessão (seed, publicação, fn_semear_empresa) segue livre
  if auth.uid() is not null and p_empresa_id is distinct from fn_empresa_atual() then
    raise exception 'só a regra da própria empresa' using errcode = '42501';
  end if;
  insert into regra_agenda (empresa_id) values (p_empresa_id)
  on conflict (empresa_id) where responsavel_id is null do nothing;
end $$;
comment on function fn_semear_regra_agenda(uuid) is 'Cria a regra de agenda padrão da empresa se ainda não existir; com sessão, só a da própria empresa (42501).';
revoke execute on function fn_semear_regra_agenda(uuid) from public, anon;
grant  execute on function fn_semear_regra_agenda(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- B2 · compromisso de outra empresa: 42501 antes do gatilho de conflito, que é security
-- definer e roda antes do WITH CHECK da RLS (devolveria título e horário da outra agenda)
-- -----------------------------------------------------------------------------
create or replace function fn_compromisso_mesma_empresa() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and new.empresa_id is distinct from fn_empresa_atual() then
    raise exception 'compromisso de outra empresa' using errcode = '42501';
  end if;
  return new;
end $$;
comment on function fn_compromisso_mesma_empresa() is 'Gatilho de compromisso (insert): com sessão, só a própria empresa (42501), antes de o gatilho de conflito ler a agenda.';

-- Gatilhos do mesmo momento rodam em ordem alfabética: "a_mesma…" vem antes de "sem_conflito"
create trigger trg_compromisso_a_mesma_empresa
  before insert on compromisso
  for each row execute function fn_compromisso_mesma_empresa();

revoke execute on function fn_compromisso_mesma_empresa() from public, anon, authenticated;
