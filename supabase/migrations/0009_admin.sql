-- =============================================================================
-- 0009_admin.sql · Administração do sistema gerado · 08/12/2026
-- Todo sistema gerado nasce com a Administração (não é um módulo que se escolhe): usuários criados
-- com e-mail e senha, permissões por pessoa e as métricas do sistema. Depende da 0001 (empresa,
-- usuario, convite, fn_empresa_atual, fn_eh_admin, fn_tocar_atualizado_em), 0002 (lead, funil,
-- etapa), 0003 (regra_agenda, compromisso), 0004 (atividade), 0005 (automacao_execucao), 0006
-- (plano, assinatura, cobranca, v_mrr) e 0007 (pg_cron, quando houver). Re-executável.
--
-- Regras:
--  * `senha_temporaria` e `criado_por` ficam fora do grant de update: mudam só pelas RPCs daqui. Um
--    gatilho copia `senha_temporaria` para auth.users.raw_app_meta_data (vai no JWT): o proxy do app
--    decide a troca obrigatória pela sessão, sem ir ao banco a cada página.
--  * `permissao_usuario` troca o padrão do papel para UMA pessoa: `concedida = true` libera o que o
--    membro não tem; `false` tira o que ele tem. O banco confere de novo (fn_pode) só o que libera
--    algo a mais (as políticas que eram só do admin); tirar um padrão vale na aplicação (pode()).
--  * `acesso_log` nasce do gatilho em usuario.ultimo_login_em (que o login já mantém): sem mexer no
--    login. Guarda 90 dias.
--  * `metricas_do_sistema` roda em SQL, só para o admin, e só na empresa dele.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. usuario: senha temporária (troca obrigatória no 1º acesso) e quem criou
-- -----------------------------------------------------------------------------
alter table usuario add column if not exists senha_temporaria boolean not null default false;
alter table usuario add column if not exists criado_por uuid references usuario(id) on delete set null;
comment on column usuario.senha_temporaria is 'A pessoa entrou com uma senha dada pela Administração ou pela publicação: o app pede a troca antes de seguir. Muda só pelas RPCs marcar_senha_temporaria e limpar_minha_senha_temporaria.';
comment on column usuario.criado_por is 'Quem criou a conta direto na Administração (nulo para quem entrou por convite ou pela publicação).';

create or replace function marcar_senha_temporaria(p_usuario_id uuid, p_valor boolean, p_criado_por boolean default false) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_servico boolean := coalesce(auth.role(), '') = 'service_role';
begin
  if not (v_servico or fn_eh_admin()) then
    raise exception 'só admin marca a senha temporária' using errcode = '42501';
  end if;
  update usuario
     set senha_temporaria = p_valor,
         criado_por = case when p_criado_por and auth.uid() is not null then auth.uid() else criado_por end
   where id = p_usuario_id
     and (v_servico or empresa_id = fn_empresa_atual());
  if not found then
    raise exception 'usuário não encontrado' using errcode = 'P0002';
  end if;
end $$;
comment on function marcar_senha_temporaria(uuid, boolean, boolean) is 'RPC (admin ou chave secreta): marca/desmarca a senha temporária de alguém da empresa; com p_criado_por, registra quem criou a conta.';

create or replace function limpar_minha_senha_temporaria() returns void
language sql security definer set search_path = public, pg_temp as $$
  update usuario set senha_temporaria = false where id = auth.uid();
$$;
comment on function limpar_minha_senha_temporaria() is 'A própria pessoa, ao criar a senha definitiva (definirSenha).';

-- A marca vai para o JWT: app_metadata.senha_temporaria em auth.users (a sessão nova já sai com ela;
-- a atual, no próximo refresh). O gatilho de sincronização da 0001 só olha email e last_sign_in_at.
create or replace function fn_senha_temporaria_no_auth() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update auth.users
     set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('senha_temporaria', new.senha_temporaria)
   where id = new.id;
  return null;
end $$;
comment on function fn_senha_temporaria_no_auth() is 'Gatilho de usuario (senha_temporaria mudou): copia a marca para auth.users.raw_app_meta_data, que o proxy lê no JWT.';
drop trigger if exists trg_usuario_senha_temporaria_no_auth on usuario;
create trigger trg_usuario_senha_temporaria_no_auth
  after update of senha_temporaria on usuario
  for each row when (old.senha_temporaria is distinct from new.senha_temporaria)
  execute function fn_senha_temporaria_no_auth();

create or replace function editar_usuario(p_usuario_id uuid, p_nome text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not fn_eh_admin() then
    raise exception 'só admin edita outra pessoa' using errcode = '42501';
  end if;
  if p_nome is null or char_length(trim(p_nome)) < 2 or char_length(trim(p_nome)) > 80 then
    raise exception 'nome entre 2 e 80 letras' using errcode = '23514';
  end if;
  update usuario set nome = trim(p_nome) where id = p_usuario_id and empresa_id = fn_empresa_atual();
  if not found then
    raise exception 'usuário não encontrado' using errcode = 'P0002';
  end if;
end $$;
comment on function editar_usuario(uuid, text) is 'RPC (admin): muda o nome de alguém da empresa (a política usuario_editar_proprio só deixa cada um mudar o próprio). O e-mail muda pelo Auth (updateUserById) e o gatilho da 0001 sincroniza.';

-- -----------------------------------------------------------------------------
-- 2. permissões por pessoa
-- -----------------------------------------------------------------------------
create table if not exists permissao_usuario (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references empresa(id) on delete cascade default fn_empresa_atual(),
  usuario_id     uuid not null references usuario(id) on delete cascade,
  permissao      text not null check (permissao ~ '^[a-z_]+(\.[a-z_]+){1,2}$' and char_length(permissao) <= 80),
  concedida      boolean not null default true,
  criado_por     uuid references usuario(id) on delete set null default auth.uid(),
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  unique (usuario_id, permissao)
);
comment on table permissao_usuario is 'Permissões por pessoa (Administração › Permissões): concedida=true libera o que o papel não tem; false tira o que o papel tem. Só diferenças do padrão viram linha.';
create index if not exists permissao_usuario_empresa_idx on permissao_usuario (empresa_id, usuario_id);
drop trigger if exists trg_permissao_usuario_atualizado on permissao_usuario;
create trigger trg_permissao_usuario_atualizado before update on permissao_usuario for each row execute function fn_tocar_atualizado_em();

-- a pessoa tem de ser da mesma empresa da linha
create or replace function fn_permissao_usuario_mesma_empresa() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from usuario u where u.id = new.usuario_id and u.empresa_id = new.empresa_id) then
    raise exception 'pessoa de outra empresa' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists trg_permissao_usuario_mesma_empresa on permissao_usuario;
create trigger trg_permissao_usuario_mesma_empresa before insert or update on permissao_usuario for each row execute function fn_permissao_usuario_mesma_empresa();

alter table permissao_usuario enable row level security;
revoke all on permissao_usuario from anon, authenticated;
grant select, insert, update, delete on permissao_usuario to authenticated;
drop policy if exists permissao_usuario_ler on permissao_usuario;
create policy permissao_usuario_ler on permissao_usuario for select to authenticated
  using (empresa_id = fn_empresa_atual() and (usuario_id = (select auth.uid()) or fn_eh_admin()));
drop policy if exists permissao_usuario_admin_cria on permissao_usuario;
create policy permissao_usuario_admin_cria on permissao_usuario for insert to authenticated
  with check (empresa_id = fn_empresa_atual() and fn_eh_admin());
drop policy if exists permissao_usuario_admin_altera on permissao_usuario;
create policy permissao_usuario_admin_altera on permissao_usuario for update to authenticated
  using (empresa_id = fn_empresa_atual() and fn_eh_admin())
  with check (empresa_id = fn_empresa_atual() and fn_eh_admin());
drop policy if exists permissao_usuario_admin_apaga on permissao_usuario;
create policy permissao_usuario_admin_apaga on permissao_usuario for delete to authenticated
  using (empresa_id = fn_empresa_atual() and fn_eh_admin());

/** admin → sempre; senão, a concessão explícita da pessoa (só o que libera algo a mais). */
create or replace function fn_pode(p_permissao text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select fn_eh_admin()
      or coalesce((select p.concedida from permissao_usuario p where p.usuario_id = auth.uid() and p.permissao = p_permissao limit 1), false);
$$;
comment on function fn_pode(text) is 'Admin, ou membro com a permissão concedida em permissao_usuario. Usada nas políticas que eram só do admin.';

-- As ações que eram só do admin passam a aceitar a concessão (a política de leitura não muda)
drop policy if exists lead_apagar_admin on lead;
create policy lead_apagar_admin on lead for delete to authenticated
  using (empresa_id = fn_empresa_atual() and fn_pode('crm.lead.apagar'));

drop policy if exists funil_inserir_admin on funil;
create policy funil_inserir_admin on funil for insert to authenticated
  with check (empresa_id = fn_empresa_atual() and fn_pode('crm.funil.gerenciar'));
drop policy if exists funil_editar_admin on funil;
create policy funil_editar_admin on funil for update to authenticated
  using (empresa_id = fn_empresa_atual() and fn_pode('crm.funil.gerenciar'))
  with check (empresa_id = fn_empresa_atual() and fn_pode('crm.funil.gerenciar'));
drop policy if exists funil_apagar_admin on funil;
create policy funil_apagar_admin on funil for delete to authenticated
  using (empresa_id = fn_empresa_atual() and fn_pode('crm.funil.gerenciar'));
drop policy if exists etapa_inserir_admin on etapa;
create policy etapa_inserir_admin on etapa for insert to authenticated
  with check (empresa_id = fn_empresa_atual() and fn_pode('crm.funil.gerenciar'));
drop policy if exists etapa_editar_admin on etapa;
create policy etapa_editar_admin on etapa for update to authenticated
  using (empresa_id = fn_empresa_atual() and fn_pode('crm.funil.gerenciar'))
  with check (empresa_id = fn_empresa_atual() and fn_pode('crm.funil.gerenciar'));
drop policy if exists etapa_apagar_admin on etapa;
create policy etapa_apagar_admin on etapa for delete to authenticated
  using (empresa_id = fn_empresa_atual() and fn_pode('crm.funil.gerenciar'));

drop policy if exists regra_agenda_admin_cria on regra_agenda;
create policy regra_agenda_admin_cria on regra_agenda for insert to authenticated
  with check (empresa_id = fn_empresa_atual() and fn_pode('agenda.regra.escrever'));
drop policy if exists regra_agenda_admin_altera on regra_agenda;
create policy regra_agenda_admin_altera on regra_agenda for update to authenticated
  using (empresa_id = fn_empresa_atual() and fn_pode('agenda.regra.escrever'))
  with check (empresa_id = fn_empresa_atual() and fn_pode('agenda.regra.escrever'));
drop policy if exists regra_agenda_admin_apaga on regra_agenda;
create policy regra_agenda_admin_apaga on regra_agenda for delete to authenticated
  using (empresa_id = fn_empresa_atual() and fn_pode('agenda.regra.escrever'));

drop policy if exists plano_inserir on plano;
create policy plano_inserir on plano for insert to authenticated
  with check (empresa_id = fn_empresa_atual() and fn_pode('assinaturas.plano.escrever'));
drop policy if exists plano_editar on plano;
create policy plano_editar on plano for update to authenticated
  using (empresa_id = fn_empresa_atual() and fn_pode('assinaturas.plano.escrever'))
  with check (empresa_id = fn_empresa_atual() and fn_pode('assinaturas.plano.escrever'));

-- -----------------------------------------------------------------------------
-- 3. acesso_log: um registro por login, pelo gatilho em usuario.ultimo_login_em
-- -----------------------------------------------------------------------------
create table if not exists acesso_log (
  id          bigserial primary key,
  empresa_id  uuid not null references empresa(id) on delete cascade,
  usuario_id  uuid not null references usuario(id) on delete cascade,
  em          timestamptz not null default now()
);
comment on table acesso_log is 'Um registro por login (gatilho em usuario.ultimo_login_em). Só o admin lê; 90 dias de retenção (job recria-admin-acessos).';
create index if not exists acesso_log_empresa_em_idx on acesso_log (empresa_id, em desc);

create or replace function fn_registrar_acesso() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.ultimo_login_em is not null and new.ultimo_login_em is distinct from old.ultimo_login_em then
    insert into acesso_log (empresa_id, usuario_id, em) values (new.empresa_id, new.id, new.ultimo_login_em);
  end if;
  return new;
end $$;
drop trigger if exists trg_usuario_registrar_acesso on usuario;
create trigger trg_usuario_registrar_acesso after update of ultimo_login_em on usuario for each row execute function fn_registrar_acesso();

alter table acesso_log enable row level security;
revoke all on acesso_log from anon, authenticated;
revoke all on sequence acesso_log_id_seq from anon, authenticated;
grant select on acesso_log to authenticated;
drop policy if exists acesso_log_admin_le on acesso_log;
create policy acesso_log_admin_le on acesso_log for select to authenticated
  using (empresa_id = fn_empresa_atual() and fn_eh_admin());

create or replace function admin_limpar_acesso_log() returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare v integer;
begin
  delete from acesso_log where em < now() - interval '90 days';
  get diagnostics v = row_count;
  return v;
end $$;
revoke execute on function admin_limpar_acesso_log() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. As métricas do sistema (Administração › Visão geral), em SQL e só para o admin
-- -----------------------------------------------------------------------------
create or replace function metricas_do_sistema(p_de timestamptz, p_ate timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_empresa uuid := fn_empresa_atual();
  v_usuarios jsonb;
  v_acessos jsonb;
  v_crm jsonb;
  v_agenda jsonb;
  v_atividades jsonb;
  v_automacoes jsonb;
  v_assinaturas jsonb;
  v_inativos jsonb;
  v_ultimos jsonb;
begin
  if not fn_eh_admin() or v_empresa is null then
    raise exception 'só admin lê as métricas do sistema' using errcode = '42501';
  end if;
  if p_de is null or p_ate is null or p_ate <= p_de then
    raise exception 'período inválido' using errcode = '22023';
  end if;

  select jsonb_build_object(
           'total', count(*),
           'ativos', count(*) filter (where u.ativo),
           'admins', count(*) filter (where u.ativo and u.papel = 'admin'),
           'membros', count(*) filter (where u.ativo and u.papel = 'membro'),
           'novos_no_periodo', count(*) filter (where u.criado_em >= p_de and u.criado_em < p_ate),
           'senha_temporaria', count(*) filter (where u.ativo and u.senha_temporaria),
           'sem_acesso_30d', count(*) filter (where u.ativo and (u.ultimo_login_em is null or u.ultimo_login_em < now() - interval '30 days')),
           'acessaram_no_periodo', (select count(distinct a.usuario_id) from acesso_log a where a.empresa_id = v_empresa and a.em >= p_de and a.em < p_ate))
    into v_usuarios
    from usuario u where u.empresa_id = v_empresa;

  select jsonb_build_object(
           'total', (select count(*) from acesso_log a where a.empresa_id = v_empresa and a.em >= p_de and a.em < p_ate),
           'anterior', (select count(*) from acesso_log a where a.empresa_id = v_empresa and a.em >= p_de - (p_ate - p_de) and a.em < p_de),
           'por_dia', coalesce((select jsonb_agg(jsonb_build_object('dia', x.dia, 'n', x.n) order by x.dia)
                                 from (select to_char(a.em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') as dia, count(*) as n from acesso_log a where a.empresa_id = v_empresa and a.em >= p_de and a.em < p_ate group by 1) x), '[]'::jsonb))
    into v_acessos;

  select jsonb_build_object(
           'leads_criados', count(*) filter (where l.criado_em >= p_de and l.criado_em < p_ate),
           'ganhos', count(*) filter (where l.status = 'ganho' and l.atualizado_em >= p_de and l.atualizado_em < p_ate),
           'valor_ganho_centavos', coalesce(sum(l.valor_estimado_centavos) filter (where l.status = 'ganho' and l.atualizado_em >= p_de and l.atualizado_em < p_ate), 0),
           'abertos', count(*) filter (where l.status = 'ativo'))
    into v_crm
    from lead l where l.empresa_id = v_empresa;

  select jsonb_build_object(
           'compromissos', count(*) filter (where c.inicio_em >= p_de and c.inicio_em < p_ate and c.status <> 'cancelado'),
           'faltas', count(*) filter (where c.inicio_em >= p_de and c.inicio_em < p_ate and c.status = 'faltou'))
    into v_agenda
    from compromisso c where c.empresa_id = v_empresa;

  select jsonb_build_object(
           'criadas', count(*) filter (where a.criado_em >= p_de and a.criado_em < p_ate),
           'concluidas', count(*) filter (where a.concluida_em >= p_de and a.concluida_em < p_ate),
           'atrasadas', count(*) filter (where a.status = 'pendente' and a.vence_em is not null and a.vence_em < now()))
    into v_atividades
    from atividade a where a.empresa_id = v_empresa;

  select jsonb_build_object(
           'execucoes', count(*) filter (where e.iniciada_em >= p_de and e.iniciada_em < p_ate),
           'falhas', count(*) filter (where e.iniciada_em >= p_de and e.iniciada_em < p_ate and e.status = 'falhou'))
    into v_automacoes
    from automacao_execucao e where e.empresa_id = v_empresa;

  select jsonb_build_object(
           'ativas', count(*) filter (where s.status = 'ativa'),
           'atrasadas', count(*) filter (where s.status = 'atrasada'),
           'novas', count(*) filter (where s.criado_em >= p_de and s.criado_em < p_ate),
           'canceladas', count(*) filter (where s.cancelada_em >= p_de and s.cancelada_em < p_ate),
           'mrr_centavos', coalesce((select m.mrr_centavos from v_mrr m where m.empresa_id = v_empresa), 0),
           'receita_centavos', coalesce((select sum(c.valor_centavos) from cobranca c where c.empresa_id = v_empresa and c.status = 'paga' and c.paga_em >= p_de and c.paga_em < p_ate), 0))
    into v_assinaturas
    from assinatura s where s.empresa_id = v_empresa;

  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'nome', u.nome, 'email', u.email, 'ultimo_login_em', u.ultimo_login_em) order by u.ultimo_login_em nulls first, u.nome), '[]'::jsonb)
    into v_inativos
    from (select * from usuario u where u.empresa_id = v_empresa and u.ativo and (u.ultimo_login_em is null or u.ultimo_login_em < now() - interval '30 days') order by u.ultimo_login_em nulls first, u.nome limit 20) u;

  select coalesce(jsonb_agg(jsonb_build_object('nome', x.nome, 'em', x.em) order by x.em desc), '[]'::jsonb)
    into v_ultimos
    from (select u.nome, a.em from acesso_log a join usuario u on u.id = a.usuario_id where a.empresa_id = v_empresa order by a.em desc limit 10) x;

  return jsonb_build_object(
    'periodo', jsonb_build_object('de', p_de, 'ate', p_ate),
    'usuarios', v_usuarios,
    'acessos', v_acessos,
    'crm', v_crm,
    'agenda', v_agenda,
    'atividades', v_atividades,
    'automacoes', v_automacoes,
    'assinaturas', v_assinaturas,
    'inativos', v_inativos,
    'ultimos_acessos', v_ultimos
  );
end $$;
comment on function metricas_do_sistema(timestamptz, timestamptz) is 'Administração › Visão geral: pessoas, acessos, e o uso de cada módulo no período, em SQL. Só admin; só a empresa dele.';

-- -----------------------------------------------------------------------------
-- 5. Grants das funções
-- -----------------------------------------------------------------------------
revoke execute on function marcar_senha_temporaria(uuid, boolean, boolean) from public, anon;
revoke execute on function limpar_minha_senha_temporaria()                  from public, anon;
revoke execute on function editar_usuario(uuid, text)                        from public, anon;
revoke execute on function fn_pode(text)                                   from public, anon;
revoke execute on function fn_permissao_usuario_mesma_empresa()            from public, anon, authenticated;
revoke execute on function fn_senha_temporaria_no_auth()                   from public, anon, authenticated;
revoke execute on function fn_registrar_acesso()                           from public, anon, authenticated;
revoke execute on function metricas_do_sistema(timestamptz, timestamptz)   from public, anon;
grant  execute on function marcar_senha_temporaria(uuid, boolean, boolean) to authenticated, service_role;
grant  execute on function limpar_minha_senha_temporaria()                  to authenticated;
grant  execute on function editar_usuario(uuid, text)                        to authenticated;
grant  execute on function fn_pode(text)                                   to authenticated;
grant  execute on function metricas_do_sistema(timestamptz, timestamptz)   to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Retenção do acesso_log (90 dias), onde há pg_cron (ver 0007)
-- -----------------------------------------------------------------------------
do $$
begin
  if to_regnamespace('cron') is null then
    raise notice '0009_admin: pg_cron indisponível; a limpeza do acesso_log fica para a chave de serviço (admin_limpar_acesso_log)';
    return;
  end if;
  perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'recria-admin-acessos';
  perform cron.schedule('recria-admin-acessos', '35 4 * * *', $j$select public.admin_limpar_acesso_log()$j$);
end $$;
