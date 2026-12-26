-- =============================================================================
-- 0002_crm.sql · reCRIA · CRM: funil, etapa, lead, nota, linha do tempo
-- Depende da 0001 (empresa, usuario, fn_empresa_atual, fn_eh_admin, fn_tocar_atualizado_em).
-- O lead aponta para a etapa por id (etapa_id FK), nunca por nome; funil_id é derivado da etapa.
-- Chaves estrangeiras compostas com empresa_id (etapa, responsável, lead da nota/evento): ninguém
-- liga uma linha da sua empresa a uma linha de outra, mesmo sabendo o id.
-- Toda mudança relevante do lead vira uma linha em lead_evento (gatilho fn_lead_historico).
-- =============================================================================

create type tipo_etapa  as enum ('normal', 'ganho', 'perdido');
create type status_lead as enum ('ativo', 'ganho', 'perdido', 'arquivado');
create type ator_evento as enum ('usuario', 'automacao', 'sistema');

-- =============================================================================
-- FUNIL e ETAPA
-- =============================================================================
create table funil (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null default fn_empresa_atual() references empresa(id) on delete cascade,
  nome           text not null check (char_length(nome) between 1 and 60),
  cor            text check (cor is null or char_length(cor) between 1 and 30),   -- nome de cor do tema ou hex
  padrao         boolean not null default false,
  posicao        integer not null default 0,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  unique (id, empresa_id)
);
comment on table funil is 'Quadro do CRM. Uma empresa pode ter vários; um é o padrão (aparece em /crm).';
create unique index ux_funil_padrao on funil (empresa_id) where padrao;
create index ix_funil_empresa on funil (empresa_id, posicao);
create trigger trg_funil_atualizado before update on funil for each row execute function fn_tocar_atualizado_em();

create table etapa (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default fn_empresa_atual() references empresa(id) on delete cascade,
  funil_id    uuid not null,
  nome        text not null check (char_length(nome) between 1 and 60),
  cor         text check (cor is null or char_length(cor) between 1 and 30),
  posicao     integer not null default 0,
  tipo        tipo_etapa not null default 'normal',
  criado_em   timestamptz not null default now(),
  foreign key (funil_id, empresa_id) references funil(id, empresa_id) on delete cascade,
  unique (id, empresa_id)
);
comment on table etapa is 'Coluna do funil. tipo ganho/perdido fecha o lead (status) ao entrar nela.';
create index ix_etapa_funil on etapa (funil_id, posicao);

-- =============================================================================
-- LEAD
-- =============================================================================
create table lead (
  id                       uuid primary key default gen_random_uuid(),
  empresa_id               uuid not null default fn_empresa_atual() references empresa(id) on delete cascade,
  nome                     text not null check (char_length(nome) between 1 and 120),
  telefone                 text check (telefone is null or char_length(telefone) <= 30),
  email                    text check (email is null or (email ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' and char_length(email) <= 254)),
  funil_id                 uuid not null,
  etapa_id                 uuid not null,
  responsavel_id           uuid,
  origem                   text check (origem is null or char_length(origem) <= 60),
  status                   status_lead not null default 'ativo',
  valor_estimado_centavos  bigint not null default 0 check (valor_estimado_centavos >= 0),
  etiquetas                text[] not null default '{}' check (cardinality(etiquetas) <= 20),
  etapa_desde              timestamptz not null default now(),
  observacoes              text check (observacoes is null or char_length(observacoes) <= 4000),
  criado_por               uuid default auth.uid() references usuario(id) on delete set null,
  criado_em                timestamptz not null default now(),
  atualizado_em            timestamptz not null default now(),
  foreign key (funil_id, empresa_id) references funil(id, empresa_id) on delete restrict,
  foreign key (etapa_id, empresa_id) references etapa(id, empresa_id) on delete restrict,
  foreign key (responsavel_id, empresa_id) references usuario(id, empresa_id) on delete set null (responsavel_id),
  unique (id, empresa_id)
);
comment on table lead is 'Contato/negociação do CRM. etapa_id decide a coluna; funil_id e status são derivados dela pelo gatilho.';
create index ix_lead_funil_etapa on lead (empresa_id, funil_id, etapa_id);
create index ix_lead_status      on lead (empresa_id, status, atualizado_em desc);
create index ix_lead_responsavel on lead (empresa_id, responsavel_id);
create index ix_lead_etapa_desde on lead (empresa_id, etapa_desde);
create trigger trg_lead_atualizado before update on lead for each row execute function fn_tocar_atualizado_em();

create table lead_nota (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default fn_empresa_atual() references empresa(id) on delete cascade,
  lead_id     uuid not null,
  texto       text not null check (char_length(trim(texto)) between 1 and 4000),
  criado_por  uuid default auth.uid() references usuario(id) on delete set null,
  criado_em   timestamptz not null default now(),
  foreign key (lead_id, empresa_id) references lead(id, empresa_id) on delete cascade
);
comment on table lead_nota is 'Anotação livre na ficha do lead.';
create index ix_lead_nota_lead on lead_nota (lead_id, criado_em desc);

create table lead_evento (
  id          bigint generated always as identity primary key,
  empresa_id  uuid not null references empresa(id) on delete cascade,
  lead_id     uuid not null,
  tipo        text not null check (char_length(tipo) between 1 and 40),
  descricao   text not null check (char_length(descricao) <= 300),
  dados       jsonb,
  ator        ator_evento not null default 'usuario',
  criado_por  uuid references usuario(id) on delete set null,
  criado_em   timestamptz not null default now(),
  foreign key (lead_id, empresa_id) references lead(id, empresa_id) on delete cascade
);
comment on table lead_evento is 'Linha do tempo do lead: criado, mudou_etapa, mudou_responsavel, mudou_status, nota. Só o gatilho e o servidor escrevem.';
create index ix_lead_evento_lead on lead_evento (lead_id, criado_em desc);

-- =============================================================================
-- Gatilhos do lead
-- =============================================================================

-- Antes de gravar: a etapa decide funil, status e etapa_desde. Roda como quem grava: a
-- consulta à etapa passa pela RLS, então etapa de outra empresa "não existe".
create or replace function fn_lead_antes_de_gravar() returns trigger
language plpgsql as $$
declare
  v_etapa etapa%rowtype;
begin
  if tg_op = 'INSERT' or new.etapa_id is distinct from old.etapa_id then
    select * into v_etapa from etapa e where e.id = new.etapa_id;
    if not found then
      raise exception 'etapa não encontrada' using errcode = 'P0002';
    end if;
    new.funil_id := v_etapa.funil_id;
    new.empresa_id := coalesce(new.empresa_id, v_etapa.empresa_id);
    if tg_op = 'UPDATE' then
      new.etapa_desde := now();
    end if;
    new.status := case v_etapa.tipo when 'ganho' then 'ganho'::status_lead when 'perdido' then 'perdido'::status_lead else 'ativo'::status_lead end;
  end if;
  return new;
end $$;
comment on function fn_lead_antes_de_gravar() is 'Gatilho do lead: etapa_id manda em funil_id, status e etapa_desde.';

create trigger trg_lead_antes_de_gravar before insert or update on lead
  for each row execute function fn_lead_antes_de_gravar();

-- Quem está agindo: GUC recria.ator (o servidor põe "automacao"/"sistema"); sem ela, usuário logado ou sistema
create or replace function fn_ator_atual() returns ator_evento
language sql stable as $$
  select case nullif(current_setting('recria.ator', true), '')
           when 'automacao' then 'automacao'::ator_evento
           when 'sistema'   then 'sistema'::ator_evento
           when 'usuario'   then 'usuario'::ator_evento
           else case when auth.uid() is null then 'sistema'::ator_evento else 'usuario'::ator_evento end
         end;
$$;

-- Depois de gravar: a linha do tempo. security definer porque lead_evento não tem grant de insert
-- para authenticated (ninguém escreve histórico à mão).
create or replace function fn_lead_historico() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_de   etapa%rowtype;
  v_para etapa%rowtype;
  v_ator ator_evento := fn_ator_atual();
  v_por  uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    insert into lead_evento (empresa_id, lead_id, tipo, descricao, dados, ator, criado_por)
    select new.empresa_id, new.id, 'criado', 'Lead criado em ' || e.nome,
           jsonb_build_object('etapa', jsonb_build_object('para_id', e.id, 'para_nome', e.nome), 'origem', new.origem),
           v_ator, v_por
      from etapa e where e.id = new.etapa_id;
    return new;
  end if;

  if new.etapa_id is distinct from old.etapa_id then
    select * into v_de   from etapa where id = old.etapa_id;
    select * into v_para from etapa where id = new.etapa_id;
    insert into lead_evento (empresa_id, lead_id, tipo, descricao, dados, ator, criado_por)
    values (new.empresa_id, new.id, 'mudou_etapa',
            'De ' || coalesce(v_de.nome, '?') || ' para ' || coalesce(v_para.nome, '?'),
            jsonb_build_object('etapa', jsonb_build_object('de_id', old.etapa_id, 'para_id', new.etapa_id, 'de_nome', v_de.nome, 'para_nome', v_para.nome),
                               'funil', jsonb_build_object('de_id', old.funil_id, 'para_id', new.funil_id)),
            v_ator, v_por);
  end if;

  if new.responsavel_id is distinct from old.responsavel_id then
    insert into lead_evento (empresa_id, lead_id, tipo, descricao, dados, ator, criado_por)
    values (new.empresa_id, new.id, 'mudou_responsavel',
            case when new.responsavel_id is null then 'Ficou sem responsável'
                 else 'Responsável: ' || coalesce((select u.nome from usuario u where u.id = new.responsavel_id), '?') end,
            jsonb_build_object('de_id', old.responsavel_id, 'para_id', new.responsavel_id),
            v_ator, v_por);
  end if;

  if new.status is distinct from old.status and new.etapa_id is not distinct from old.etapa_id then
    insert into lead_evento (empresa_id, lead_id, tipo, descricao, dados, ator, criado_por)
    values (new.empresa_id, new.id, 'mudou_status', 'Status: ' || new.status::text,
            jsonb_build_object('de', old.status, 'para', new.status), v_ator, v_por);
  end if;

  return new;
end $$;
comment on function fn_lead_historico() is 'Gatilho do lead: grava lead_evento (criado, mudou_etapa, mudou_responsavel, mudou_status).';

create trigger trg_lead_historico after insert or update on lead
  for each row execute function fn_lead_historico();

-- A nota também entra na linha do tempo
create or replace function fn_lead_nota_historico() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into lead_evento (empresa_id, lead_id, tipo, descricao, dados, ator, criado_por)
  values (new.empresa_id, new.lead_id, 'nota', left(new.texto, 300), jsonb_build_object('nota_id', new.id), fn_ator_atual(), auth.uid());
  return new;
end $$;
create trigger trg_lead_nota_historico after insert on lead_nota
  for each row execute function fn_lead_nota_historico();

-- =============================================================================
-- RPC mover_lead · a ação do kanban. security invoker: a RLS de quem chama vale no update
-- e o gatilho recusa etapa de outra empresa (P0002).
-- =============================================================================
create or replace function mover_lead(p_lead_id uuid, p_etapa_id uuid) returns lead
language plpgsql set search_path = public, pg_temp as $$
declare
  v lead%rowtype;
begin
  update lead set etapa_id = p_etapa_id where id = p_lead_id returning * into v;
  if not found then
    raise exception 'lead não encontrado' using errcode = 'P0002';
  end if;
  return v;
end $$;
comment on function mover_lead(uuid, uuid) is 'RPC: move o lead para a etapa (mesmo funil ou outro); o gatilho ajusta funil/status e grava lead_evento.';

-- =============================================================================
-- Execução
-- =============================================================================
revoke execute on function fn_lead_antes_de_gravar()   from public, anon, authenticated;
revoke execute on function fn_lead_historico()         from public, anon, authenticated;
revoke execute on function fn_lead_nota_historico()    from public, anon, authenticated;
revoke execute on function fn_ator_atual()             from public, anon;
revoke execute on function mover_lead(uuid, uuid)      from public, anon;
grant  execute on function fn_ator_atual()             to authenticated;
grant  execute on function mover_lead(uuid, uuid)      to authenticated;

-- =============================================================================
-- Grants e RLS (padrão da 0001)
-- =============================================================================
revoke all on funil, etapa, lead, lead_nota, lead_evento from anon, authenticated;
revoke all on sequence lead_evento_id_seq from anon, authenticated;

grant select, insert, update, delete on funil     to authenticated;   -- escrita só admin (policy)
grant select, insert, update, delete on etapa     to authenticated;   -- idem
grant select, insert, update, delete on lead      to authenticated;   -- delete só admin (policy)
grant select, insert, delete        on lead_nota  to authenticated;   -- delete: autor ou admin (policy)
grant select                        on lead_evento to authenticated;  -- só o gatilho escreve

alter table funil       enable row level security;
alter table etapa       enable row level security;
alter table lead        enable row level security;
alter table lead_nota   enable row level security;
alter table lead_evento enable row level security;

create policy funil_ler on funil for select to authenticated
  using (empresa_id = fn_empresa_atual());
create policy funil_inserir_admin on funil for insert to authenticated
  with check (empresa_id = fn_empresa_atual() and fn_eh_admin());
create policy funil_editar_admin on funil for update to authenticated
  using (empresa_id = fn_empresa_atual() and fn_eh_admin())
  with check (empresa_id = fn_empresa_atual() and fn_eh_admin());
create policy funil_apagar_admin on funil for delete to authenticated
  using (empresa_id = fn_empresa_atual() and fn_eh_admin());

create policy etapa_ler on etapa for select to authenticated
  using (empresa_id = fn_empresa_atual());
create policy etapa_inserir_admin on etapa for insert to authenticated
  with check (empresa_id = fn_empresa_atual() and fn_eh_admin());
create policy etapa_editar_admin on etapa for update to authenticated
  using (empresa_id = fn_empresa_atual() and fn_eh_admin())
  with check (empresa_id = fn_empresa_atual() and fn_eh_admin());
create policy etapa_apagar_admin on etapa for delete to authenticated
  using (empresa_id = fn_empresa_atual() and fn_eh_admin());

create policy lead_ler on lead for select to authenticated
  using (empresa_id = fn_empresa_atual());
create policy lead_inserir on lead for insert to authenticated
  with check (empresa_id = fn_empresa_atual());
create policy lead_editar on lead for update to authenticated
  using (empresa_id = fn_empresa_atual())
  with check (empresa_id = fn_empresa_atual());
create policy lead_apagar_admin on lead for delete to authenticated
  using (empresa_id = fn_empresa_atual() and fn_eh_admin());

create policy lead_nota_ler on lead_nota for select to authenticated
  using (empresa_id = fn_empresa_atual());
create policy lead_nota_inserir on lead_nota for insert to authenticated
  with check (empresa_id = fn_empresa_atual());
create policy lead_nota_apagar on lead_nota for delete to authenticated
  using (empresa_id = fn_empresa_atual() and (criado_por = (select auth.uid()) or fn_eh_admin()));

create policy lead_evento_ler on lead_evento for select to authenticated
  using (empresa_id = fn_empresa_atual());
