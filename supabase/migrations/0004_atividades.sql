-- =============================================================================
-- 0004_atividades.sql · Módulo Atividades (frente 9)
-- Depende da 0001_base (empresa, usuario, fn_empresa_atual(), fn_eh_admin(),
-- fn_tocar_atualizado_em()) e da 0002_crm (lead). Aplicar depois delas.
--
-- atividade  tarefa da equipe: título, prazo (vence_em, timestamptz; "hoje" é o dia
--            no fuso da empresa, decidido no servidor), dono, lead opcional e
--            prioridade 1..4 (1 = urgente … 4 = baixa). Nasce manual ou de uma
--            automação (origem = 'automacao' + automacao_execucao_id/automacao_passo):
--            o índice único PARCIAL faz a frente 10 receber 23505 ao repetir um passo,
--            e as tarefas manuais ficam fora dele.
-- RPCs       concluir_atividade (idempotente), reabrir_atividade, adiar_atividade.
-- =============================================================================

create table atividade (
  id                    uuid primary key default gen_random_uuid(),
  empresa_id            uuid not null references empresa(id) on delete cascade default fn_empresa_atual(),
  titulo                text not null check (char_length(titulo) between 1 and 200),
  descricao             text check (char_length(descricao) <= 4000),
  status                text not null default 'pendente' check (status in ('pendente', 'feita', 'cancelada')),
  prioridade            smallint not null default 3 check (prioridade between 1 and 4),   -- 1 urgente · 2 alta · 3 normal · 4 baixa
  vence_em              timestamptz,
  responsavel_id        uuid references usuario(id) on delete set null,
  lead_id               uuid references lead(id) on delete set null,
  origem                text not null default 'manual' check (origem in ('manual', 'automacao')),
  automacao_execucao_id uuid,                 -- automacao_execucao(id) da 0005; sem FK porque a 0005 vem depois
  automacao_passo       integer,
  concluida_em          timestamptz,
  concluida_por         uuid references usuario(id) on delete set null,
  criado_por            uuid references usuario(id) on delete set null default auth.uid(),
  criado_em             timestamptz not null default now(),
  atualizado_em         timestamptz not null default now(),
  constraint atividade_automacao_check check (
    (origem = 'automacao' and automacao_execucao_id is not null and automacao_passo is not null)
    or (origem = 'manual' and automacao_execucao_id is null and automacao_passo is null)
  )
);
comment on table atividade is 'Tarefas da equipe (Hoje · Atrasadas · Próximas · Feitas). Automações criam com origem = automacao.';
comment on column atividade.prioridade is '1 = urgente, 2 = alta, 3 = normal (padrão), 4 = baixa.';
comment on column atividade.vence_em is 'Prazo. "Hoje" é o dia civil no fuso da empresa (regra_agenda.fuso), não em UTC.';
comment on column atividade.automacao_execucao_id is 'Execução da automação que criou a tarefa (0005). Com automacao_passo forma a chave única parcial.';

-- Único só para tarefas de automação: repetir um passo dá 23505; manuais ficam fora
create unique index atividade_automacao_passo_unico on atividade (automacao_execucao_id, automacao_passo)
  where automacao_execucao_id is not null;
create index atividade_empresa_status_vence_idx on atividade (empresa_id, status, vence_em);
create index atividade_lead_idx on atividade (lead_id) where lead_id is not null;
create index atividade_responsavel_idx on atividade (empresa_id, responsavel_id) where status = 'pendente';

create trigger trg_atividade_atualizado before update on atividade
  for each row execute function fn_tocar_atualizado_em();

-- -----------------------------------------------------------------------------
-- concluida_em / concluida_por acompanham o status (seja pela RPC, seja por update
-- direto de status): ao virar 'feita' carimba uma vez; ao sair de 'feita' limpa.
-- -----------------------------------------------------------------------------
create or replace function fn_atividade_conclusao() returns trigger
language plpgsql as $$
begin
  if new.status = 'feita' then
    if tg_op = 'INSERT' or old.status <> 'feita' then
      new.concluida_em  := coalesce(new.concluida_em, now());
      new.concluida_por := coalesce(new.concluida_por, auth.uid());
    end if;
  else
    new.concluida_em  := null;
    new.concluida_por := null;
  end if;
  return new;
end $$;
comment on function fn_atividade_conclusao() is 'Gatilho: concluida_em/concluida_por seguem o status (carimba ao virar feita, limpa ao reabrir).';

create trigger trg_atividade_conclusao before insert or update of status on atividade
  for each row execute function fn_atividade_conclusao();

-- -----------------------------------------------------------------------------
-- RPCs (security invoker: a RLS da empresa decide o que a pessoa alcança)
-- -----------------------------------------------------------------------------
create or replace function concluir_atividade(p_id uuid) returns atividade
language plpgsql set search_path = public, pg_temp as $$
declare
  v atividade;
begin
  if auth.uid() is null then
    raise exception 'não autenticado' using errcode = '42501';
  end if;
  update atividade
     set status = 'feita'
   where id = p_id and empresa_id = fn_empresa_atual() and status <> 'cancelada'
   returning * into v;
  if v.id is null then
    raise exception 'Atividade não encontrada' using errcode = 'P0002';
  end if;
  return v;
end $$;
comment on function concluir_atividade(uuid) is 'Marca a atividade como feita. Idempotente: repetir mantém concluida_em/concluida_por da primeira vez.';

create or replace function reabrir_atividade(p_id uuid) returns atividade
language plpgsql set search_path = public, pg_temp as $$
declare
  v atividade;
begin
  if auth.uid() is null then
    raise exception 'não autenticado' using errcode = '42501';
  end if;
  update atividade
     set status = 'pendente'
   where id = p_id and empresa_id = fn_empresa_atual()
   returning * into v;
  if v.id is null then
    raise exception 'Atividade não encontrada' using errcode = 'P0002';
  end if;
  return v;
end $$;
comment on function reabrir_atividade(uuid) is 'Volta uma atividade feita ou cancelada para pendente (limpa concluida_em).';

create or replace function adiar_atividade(p_id uuid, p_para timestamptz) returns atividade
language plpgsql set search_path = public, pg_temp as $$
declare
  v atividade;
begin
  if auth.uid() is null then
    raise exception 'não autenticado' using errcode = '42501';
  end if;
  update atividade
     set vence_em = p_para
   where id = p_id and empresa_id = fn_empresa_atual() and status = 'pendente'
   returning * into v;
  if v.id is null then
    raise exception 'Atividade não encontrada ou já encerrada' using errcode = 'P0002';
  end if;
  return v;
end $$;
comment on function adiar_atividade(uuid, timestamptz) is 'Troca o prazo de uma atividade pendente.';

-- -----------------------------------------------------------------------------
-- Privilégios e RLS
-- -----------------------------------------------------------------------------
revoke execute on function fn_atividade_conclusao()              from public, anon, authenticated;
revoke execute on function concluir_atividade(uuid)              from public, anon;
revoke execute on function reabrir_atividade(uuid)               from public, anon;
revoke execute on function adiar_atividade(uuid, timestamptz)    from public, anon;
grant  execute on function concluir_atividade(uuid)              to authenticated;
grant  execute on function reabrir_atividade(uuid)               to authenticated;
grant  execute on function adiar_atividade(uuid, timestamptz)    to authenticated;

alter table atividade enable row level security;
revoke all on atividade from anon, authenticated;
-- colunas de sistema (empresa_id, origem, automacao_*, concluida_*, criado_*) sem update
grant select, insert on atividade to authenticated;
grant update (titulo, descricao, status, prioridade, vence_em, responsavel_id, lead_id) on atividade to authenticated;

create policy atividade_empresa on atividade for all to authenticated
  using (empresa_id = fn_empresa_atual())
  with check (empresa_id = fn_empresa_atual());
