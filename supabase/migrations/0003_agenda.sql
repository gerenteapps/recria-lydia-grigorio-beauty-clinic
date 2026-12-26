-- =============================================================================
-- 0003_agenda.sql · Módulo Agenda (frente 9)
-- Depende da 0001_base (empresa, usuario, notificacao, fn_empresa_atual(),
-- fn_eh_admin(), fn_tocar_atualizado_em()) e da 0002_crm (lead). Aplicar depois
-- delas, numa transação só. Postgres 15+.
--
-- regra_agenda  horário de atendimento da empresa (responsavel_id nulo) ou de um
--               responsável (vence a da empresa). Lida pelo app (lib/agenda/regras.ts)
--               e pelo trigger de conflito (só o intervalo_min e o fuso).
-- compromisso   reunião/atendimento ligado a um lead. O conflito é decidido AQUI,
--               pelo trigger fn_sem_conflito_agenda (SQLSTATE 23P01), não só na tela:
--               ignora cancelados, respeita o intervalo_min da regra e deixa passar
--               quando um admin força (forcado = true).
-- Lembretes: /api/tarefas/lembretes (pg_cron recria-lembretes, */5 * * * *, na 0007)
--               cria notificacao 60 min antes e carimba lembrete_enviado_em.
-- Automações (0005, frente 10): o gatilho `agendamento` lê insert/update de status
--               desta tabela (fn_compromisso_para_fila é da 0005).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- regra_agenda
-- -----------------------------------------------------------------------------
create table regra_agenda (
  id                 uuid primary key default gen_random_uuid(),
  empresa_id         uuid not null references empresa(id) on delete cascade default fn_empresa_atual(),
  responsavel_id     uuid references usuario(id) on delete cascade,            -- nulo = regra da empresa inteira
  dias_semana        smallint[] not null default '{1,2,3,4,5}'::smallint[],    -- ISO: 1 = segunda … 7 = domingo
  hora_inicio        time not null default '08:00',
  hora_fim           time not null default '18:00',
  duracao_padrao_min integer not null default 60,
  intervalo_min      integer not null default 0,                               -- respiro entre compromissos
  aviso_minimo_min   integer not null default 60,                              -- antecedência mínima para marcar
  fuso               text not null default 'America/Sao_Paulo',
  criado_em          timestamptz not null default now(),
  atualizado_em      timestamptz not null default now(),
  constraint regra_agenda_dias_check      check (cardinality(dias_semana) >= 1 and dias_semana <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]),
  constraint regra_agenda_horas_check     check (hora_fim > hora_inicio),
  constraint regra_agenda_duracao_check   check (duracao_padrao_min between 15 and 480),
  constraint regra_agenda_intervalo_check check (intervalo_min between 0 and 240),
  constraint regra_agenda_aviso_check     check (aviso_minimo_min between 0 and 10080),
  constraint regra_agenda_fuso_check      check (char_length(fuso) between 3 and 64)
);
comment on table regra_agenda is 'Horário de atendimento: uma linha por empresa (responsavel_id nulo) e, opcionalmente, uma por responsável.';
comment on column regra_agenda.dias_semana is 'Dias atendidos, ISO (1 = segunda … 7 = domingo).';
comment on column regra_agenda.intervalo_min is 'Minutos de respiro entre dois compromissos do mesmo responsável; o trigger de conflito respeita.';

create unique index regra_agenda_empresa_unica     on regra_agenda (empresa_id) where responsavel_id is null;
create unique index regra_agenda_responsavel_unica on regra_agenda (empresa_id, responsavel_id) where responsavel_id is not null;

create trigger trg_regra_agenda_atualizado before update on regra_agenda
  for each row execute function fn_tocar_atualizado_em();

-- -----------------------------------------------------------------------------
-- compromisso
-- -----------------------------------------------------------------------------
create table compromisso (
  id                  uuid primary key default gen_random_uuid(),
  empresa_id          uuid not null references empresa(id) on delete cascade default fn_empresa_atual(),
  lead_id             uuid references lead(id) on delete set null,
  titulo              text not null check (char_length(titulo) between 1 and 120),
  inicio_em           timestamptz not null,
  fim_em              timestamptz not null,
  status              text not null default 'agendado'
                      check (status in ('agendado', 'confirmado', 'realizado', 'faltou', 'cancelado')),
  responsavel_id      uuid references usuario(id) on delete set null,          -- nulo = empresa inteira (bloqueia todos)
  observacoes         text check (char_length(observacoes) <= 2000),
  lembrete_enviado_em timestamptz,                                             -- carimbado por /api/tarefas/lembretes (uma vez só)
  forcado             boolean not null default false,                          -- admin passou por cima do conflito
  criado_por          uuid references usuario(id) on delete set null default auth.uid(),
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now(),
  constraint compromisso_periodo_check check (fim_em > inicio_em and fim_em <= inicio_em + interval '24 hours')
);
comment on table compromisso is 'Compromissos da agenda, ligados a leads. Conflito decidido pelo trigger fn_sem_conflito_agenda (23P01).';
comment on column compromisso.forcado is 'Verdadeiro quando um admin marcou mesmo com conflito; o trigger não confere.';
comment on column compromisso.lembrete_enviado_em is 'Quando o lembrete em app foi criado (60 min antes). Só o servidor escreve.';

create index compromisso_empresa_inicio_idx on compromisso (empresa_id, inicio_em);
create index compromisso_lead_idx           on compromisso (lead_id) where lead_id is not null;
create index compromisso_lembrete_idx       on compromisso (inicio_em)
  where lembrete_enviado_em is null and status in ('agendado', 'confirmado');

create trigger trg_compromisso_atualizado before update on compromisso
  for each row execute function fn_tocar_atualizado_em();

-- -----------------------------------------------------------------------------
-- Conflito de horário (decidido no banco)
-- Compara [inicio, fim + intervalo) por responsável; responsavel_id nulo conflita
-- com qualquer um. Ignora cancelados e exclui a própria linha no update. Sai com
-- SQLSTATE 23P01 (exclusion_violation) e a mensagem pronta para a tela, salvo
-- quando new.forcado (só admin pode ligar essa bandeira: 42501 para os demais).
-- -----------------------------------------------------------------------------
create or replace function fn_sem_conflito_agenda() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_intervalo integer := 0;
  v_fuso      text    := 'America/Sao_Paulo';
  v_outro     record;
begin
  if new.forcado and (tg_op = 'INSERT' or not old.forcado)
     and auth.uid() is not null and not fn_eh_admin() then
    raise exception 'Só um administrador pode forçar um horário com conflito'
      using errcode = '42501';
  end if;

  -- Cancelado e forçado não disputam horário; período invertido fica para o check (23514)
  if new.status = 'cancelado' or new.forcado or new.fim_em <= new.inicio_em then
    return new;
  end if;

  -- Regra do responsável vence a da empresa; sem regra, zero de intervalo
  select r.intervalo_min, r.fuso into v_intervalo, v_fuso
    from regra_agenda r
   where r.empresa_id = new.empresa_id
     and (r.responsavel_id is null or r.responsavel_id = new.responsavel_id)
   order by r.responsavel_id nulls last
   limit 1;
  v_intervalo := coalesce(v_intervalo, 0);
  v_fuso      := coalesce(v_fuso, 'America/Sao_Paulo');

  select c.id, c.titulo, c.inicio_em, c.fim_em into v_outro
    from compromisso c
   where c.empresa_id = new.empresa_id
     and c.id <> new.id
     and c.status <> 'cancelado'
     and (new.responsavel_id is null or c.responsavel_id is null or c.responsavel_id = new.responsavel_id)
     and tstzrange(c.inicio_em,   c.fim_em   + make_interval(mins => v_intervalo), '[)')
      && tstzrange(new.inicio_em, new.fim_em + make_interval(mins => v_intervalo), '[)')
   order by c.inicio_em
   limit 1;

  if found then
    raise exception 'Esse horário conflita com "%" (% às % – %)',
        v_outro.titulo,
        to_char(v_outro.inicio_em at time zone v_fuso, 'DD/MM'),
        to_char(v_outro.inicio_em at time zone v_fuso, 'HH24:MI'),
        to_char(v_outro.fim_em    at time zone v_fuso, 'HH24:MI')
      using errcode = '23P01',
            detail  = v_outro.id::text,
            hint    = case when v_intervalo > 0
                           then format('A regra pede %s min entre compromissos.', v_intervalo)
                           else 'Escolha outro horário ou, como administrador, force a marcação.' end;
  end if;
  return new;
end $$;
comment on function fn_sem_conflito_agenda() is 'Gatilho de compromisso: recusa sobreposição (23P01) por responsável, com intervalo_min da regra; ignora cancelados e forcado.';

create trigger trg_compromisso_sem_conflito
  before insert or update of inicio_em, fim_em, responsavel_id, status, forcado on compromisso
  for each row execute function fn_sem_conflito_agenda();

-- -----------------------------------------------------------------------------
-- Regra padrão da empresa (segunda a sexta, 08:00–18:00, 60 min)
-- A 0001 (fn_semear_empresa) chama no 1º cadastro se a função existir; a tela de
-- Regras também pode chamar. Idempotente.
-- -----------------------------------------------------------------------------
create or replace function fn_semear_regra_agenda(p_empresa_id uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into regra_agenda (empresa_id) values (p_empresa_id)
  on conflict (empresa_id) where responsavel_id is null do nothing;
$$;
comment on function fn_semear_regra_agenda(uuid) is 'Cria a regra de agenda padrão da empresa se ainda não existir.';

-- Empresas que já existiam antes desta migração ganham a regra padrão
insert into regra_agenda (empresa_id)
select e.id from empresa e
on conflict (empresa_id) where responsavel_id is null do nothing;

-- -----------------------------------------------------------------------------
-- Privilégios e RLS
-- -----------------------------------------------------------------------------
revoke execute on function fn_sem_conflito_agenda()        from public, anon, authenticated;
revoke execute on function fn_semear_regra_agenda(uuid)    from public, anon;
grant  execute on function fn_semear_regra_agenda(uuid)    to authenticated;

alter table regra_agenda enable row level security;
alter table compromisso  enable row level security;

revoke all on regra_agenda, compromisso from anon, authenticated;

-- regra_agenda: todos leem; só admin escreve (política abaixo)
grant select, insert, delete on regra_agenda to authenticated;
grant update (responsavel_id, dias_semana, hora_inicio, hora_fim, duracao_padrao_min, intervalo_min, aviso_minimo_min, fuso)
  on regra_agenda to authenticated;

-- compromisso: colunas de sistema (empresa_id, lembrete_enviado_em, criado_*) sem update
grant select, insert on compromisso to authenticated;
grant update (lead_id, titulo, inicio_em, fim_em, status, responsavel_id, observacoes, forcado)
  on compromisso to authenticated;

create policy regra_agenda_empresa_le on regra_agenda for select to authenticated
  using (empresa_id = fn_empresa_atual());
create policy regra_agenda_admin_cria on regra_agenda for insert to authenticated
  with check (empresa_id = fn_empresa_atual() and fn_eh_admin());
create policy regra_agenda_admin_altera on regra_agenda for update to authenticated
  using (empresa_id = fn_empresa_atual() and fn_eh_admin())
  with check (empresa_id = fn_empresa_atual() and fn_eh_admin());
create policy regra_agenda_admin_apaga on regra_agenda for delete to authenticated
  using (empresa_id = fn_empresa_atual() and fn_eh_admin());

create policy compromisso_empresa on compromisso for all to authenticated
  using (empresa_id = fn_empresa_atual())
  with check (empresa_id = fn_empresa_atual());
