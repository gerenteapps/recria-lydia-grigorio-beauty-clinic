-- =============================================================================
-- 0005_automacoes.sql · Módulo Automações ("quando → se → então")
-- Porte do academy-system (schema.sql l. 7406–7590 e 9891–9980) para o template:
-- nomes em pt-BR no singular, `empresa_id`, sem canais/WhatsApp/grupo/venda.
--
-- Depende de: 0001_base (empresa, usuario, notificacao, fn_empresa_atual, fn_eh_admin,
-- fn_tocar_atualizado_em), 0002_crm (funil, etapa, lead), 0003_agenda (compromisso;
-- o gatilho só é criado se a tabela existir) e 0004_atividades (atividade, usada pela
-- ação criar_tarefa no servidor, não aqui).
--
-- Como funciona:
--  1. Captura: gatilhos AFTER em `lead` e `compromisso` só INSEREM em `automacao_evento`
--     (a fila). Saem cedo sem regra ativa do tipo ou com captura desligada e nunca
--     derrubam a escrita do CRM (exception when others → warning).
--  2. O executor (POST /api/tarefas/automacoes, chamado pelo pg_cron) reivindica
--     eventos e execuções vencidas pelas RPCs com FOR UPDATE SKIP LOCKED + lease
--     (`locked_until`), avalia barreiras e grava execuções, passos e descartes.
--  3. `automacao_controle` (uma linha): modo `simulacao` (só prévia) ou `real`.
-- RLS: leitura por empresa; escrita só pelas RPCs (service role) ou security definer.
-- =============================================================================

-- ─── automacao (a regra) ─────────────────────────────────────────────────────
create table if not exists automacao (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references empresa(id) on delete cascade,
  nome           text not null,
  descricao      text,
  status         text not null default 'rascunho',
  status_motivo  text,
  status_em      timestamptz not null default now(),
  ativada_em     timestamptz,
  gatilho_tipo   text,
  definicao      jsonb not null,
  versao         integer not null default 1,
  criado_por     uuid references usuario(id) on delete set null,
  atualizado_por uuid references usuario(id) on delete set null,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  excluida_em    timestamptz,
  excluida_por   uuid,
  constraint automacao_nome_check check (char_length(btrim(nome)) between 3 and 120),
  constraint automacao_descricao_check check (descricao is null or char_length(descricao) <= 1000),
  constraint automacao_status_check check (status in ('rascunho', 'ativa', 'pausada', 'pausada_pelo_sistema')),
  constraint automacao_status_motivo_check check (status_motivo is null or char_length(status_motivo) <= 300),
  constraint automacao_gatilho_tipo_check check (
    gatilho_tipo is null
    or gatilho_tipo in ('lead_criado', 'lead_mudou_coluna', 'responsavel_mudou', 'agendamento', 'parado_na_coluna')
  ),
  -- definicao ≤ 128 KB e coerente com gatilho_tipo; ativa/pausada exigem gatilho
  constraint automacao_definicao_check check (jsonb_typeof(definicao) = 'object' and octet_length(definicao::text) <= 131072),
  constraint automacao_gatilho_coerente check (not ((definicao -> 'gatilho' ->> 'tipo') is distinct from gatilho_tipo)),
  constraint automacao_gatilho_obrigatorio check (status = 'rascunho' or gatilho_tipo is not null),
  constraint automacao_versao_check check (versao >= 1)
);
comment on table automacao is 'Regra "quando → se → então". A definição vigente fica aqui; cada versão salva vai para automacao_versao.';
create index if not exists automacao_empresa_ativa_idx on automacao (empresa_id, gatilho_tipo) where status = 'ativa' and excluida_em is null;

drop trigger if exists automacao_tocar on automacao;
create trigger automacao_tocar before update on automacao
  for each row execute function fn_tocar_atualizado_em();

-- ─── automacao_versao (imutável) ─────────────────────────────────────────────
create table if not exists automacao_versao (
  automacao_id uuid not null references automacao(id) on delete cascade,
  versao       integer not null,
  empresa_id   uuid not null,
  nome         text not null,
  definicao    jsonb not null,
  salva_por    uuid,
  salva_em     timestamptz not null default now(),
  primary key (automacao_id, versao)
);
comment on table automacao_versao is 'Cada versão salva da definição. Imutável: a execução fixa a versão com que começou.';

create or replace function fn_automacao_versao_imutavel() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'automacao_versao é imutável: grave uma versão nova' using errcode = '55000';
end $$;
drop trigger if exists automacao_versao_imutavel on automacao_versao;
create trigger automacao_versao_imutavel before update on automacao_versao
  for each row execute function fn_automacao_versao_imutavel();

-- ─── automacao_evento (a fila; sem FKs: o lead pode sumir, a fila é limpa) ──
create table if not exists automacao_evento (
  id                  bigint generated always as identity primary key,
  empresa_id          uuid not null,
  lead_id             uuid not null,
  tipo                text not null,
  automacao_id        uuid,
  dados               jsonb not null default '{}'::jsonb,
  ator                text not null,
  ator_usuario_id     uuid,
  origem_automacao_id uuid,
  origem_execucao_id  uuid,
  profundidade        smallint not null default 0,
  ocorrido_em         timestamptz not null default clock_timestamp(),
  status              text not null default 'pendente',
  tentativas          smallint not null default 0,
  disponivel_em       timestamptz not null default now(),
  locked_until        timestamptz,
  processado_em       timestamptz,
  erro                text,
  constraint automacao_evento_tipo_check check (tipo in ('lead_criado', 'lead_alterado', 'agendamento', 'parado_na_coluna')),
  constraint automacao_evento_ator_check check (ator in ('usuario', 'automacao', 'sistema')),
  constraint automacao_evento_dados_check check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 8192),
  -- "parado na coluna" é dirigido a uma automação; os outros não
  constraint automacao_evento_dirigido_check check ((tipo = 'parado_na_coluna') = (automacao_id is not null)),
  constraint automacao_evento_status_check check (status in ('pendente', 'processando', 'processado', 'ignorado', 'erro')),
  constraint automacao_evento_lock_check check (status <> 'processando' or locked_until is not null),
  constraint automacao_evento_profundidade_check check (profundidade >= 0),
  constraint automacao_evento_tentativas_check check (tentativas >= 0),
  constraint automacao_evento_erro_check check (erro is null or char_length(erro) <= 500)
);
comment on table automacao_evento is 'Fila alimentada pelos gatilhos de lead e compromisso. Reivindicada por automacao_pegar_eventos (SKIP LOCKED + lease).';
create index if not exists automacao_evento_fila_idx on automacao_evento (disponivel_em, id) where status in ('pendente', 'processando');
create index if not exists automacao_evento_lead_idx on automacao_evento (lead_id, id);

-- ─── automacao_execucao ──────────────────────────────────────────────────────
create table if not exists automacao_execucao (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null,
  automacao_id    uuid not null references automacao(id) on delete cascade,
  versao          integer not null,
  lead_id         uuid not null references lead(id) on delete cascade,
  evento_id       bigint,
  profundidade    smallint not null default 0,
  status          text not null default 'em_andamento',
  passo_atual     smallint not null default 0,
  proximo_em      timestamptz not null default now(),
  locked_until    timestamptz,
  tentativa_passo smallint not null default 0,
  contexto        jsonb not null default '{}'::jsonb,
  motivo          text,
  alerta          boolean not null default false,
  iniciada_em     timestamptz not null default now(),
  atualizada_em   timestamptz not null default now(),
  terminada_em    timestamptz,
  constraint automacao_execucao_status_check check (status in ('em_andamento', 'esperando', 'concluida', 'falhou', 'cancelada', 'simulada')),
  constraint automacao_execucao_contexto_check check (jsonb_typeof(contexto) = 'object'),
  constraint automacao_execucao_motivo_check check (motivo is null or char_length(motivo) <= 300),
  constraint automacao_execucao_profundidade_check check (profundidade >= 0),
  -- o mesmo evento não cria duas execuções da mesma automação (reprocesso = 23505)
  constraint automacao_execucao_evento_uk unique (automacao_id, evento_id)
);
comment on table automacao_execucao is 'Uma passada da automação por um lead. Toda escrita do executor filtra por locked_until (o token da reivindicação).';
-- no máximo uma execução ativa por (automação, lead)
create unique index if not exists automacao_execucao_ativa_uk on automacao_execucao (automacao_id, lead_id) where status in ('em_andamento', 'esperando');
create index if not exists automacao_execucao_vencida_idx on automacao_execucao (proximo_em) where status in ('em_andamento', 'esperando');
create index if not exists automacao_execucao_lead_idx on automacao_execucao (lead_id, iniciada_em desc);
create index if not exists automacao_execucao_automacao_idx on automacao_execucao (automacao_id, iniciada_em desc);

-- ─── automacao_execucao_passo (o log de cada passo e tentativa) ──────────────
create table if not exists automacao_execucao_passo (
  id           bigint generated always as identity primary key,
  execucao_id  uuid not null references automacao_execucao(id) on delete cascade,
  empresa_id   uuid not null,
  automacao_id uuid not null,
  indice       smallint not null,
  tipo         text not null,
  tentativa    smallint not null default 1,
  status       text not null,
  resultado    jsonb,
  erro_codigo  text,
  erro         text,
  erro_detalhe text,
  iniciado_em  timestamptz not null default now(),
  terminado_em timestamptz,
  constraint automacao_execucao_passo_status_check check (status in ('executando', 'feito', 'pulado', 'falhou', 'incerto', 'esperando', 'simulado')),
  constraint automacao_execucao_passo_erro_check check (erro is null or char_length(erro) <= 500),
  constraint automacao_execucao_passo_erro_detalhe_check check (erro_detalhe is null or char_length(erro_detalhe) <= 2000),
  constraint automacao_execucao_passo_tentativa_uk unique (execucao_id, indice, tentativa)
);
comment on table automacao_execucao_passo is 'Histórico de cada passo: executando → feito | pulado | falhou | incerto | esperando | simulado.';

-- ─── automacao_descarte ("por que não rodou") ────────────────────────────────
create table if not exists automacao_descarte (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null,
  automacao_id uuid not null references automacao(id) on delete cascade,
  lead_id      uuid not null references lead(id) on delete cascade,
  evento_id    bigint,
  motivo       text not null,
  detalhe      jsonb,
  criado_em    timestamptz not null default now(),
  constraint automacao_descarte_motivo_check check (
    motivo in ('condicoes', 'intervalo_minimo', 'ja_em_andamento', 'cadeia', 'propria', 'limite_lead', 'limite_regra', 'atrasado')
  )
);
comment on table automacao_descarte is 'A primeira barreira que barrou o evento para esta automação. Apagado depois de 14 dias.';
create index if not exists automacao_descarte_automacao_idx on automacao_descarte (automacao_id, criado_em desc);

-- ─── automacao_controle (uma linha: o interruptor) ───────────────────────────
create table if not exists automacao_controle (
  id             boolean primary key default true,
  modo           text not null default 'simulacao',
  captura_ligada boolean not null default true,
  motor_visto_em timestamptz,
  atualizado_em  timestamptz not null default now(),
  constraint automacao_controle_id_check check (id),
  constraint automacao_controle_modo_check check (modo in ('simulacao', 'real'))
);
comment on table automacao_controle is 'Interruptor do motor: modo simulacao (só prévia, nada sai das tabelas automacao_*) ou real; captura ligada; sinal de vida.';
insert into automacao_controle (id) values (true) on conflict (id) do nothing;

-- ─── automacao_parado_disparo (um disparo por estadia na coluna) ─────────────
create table if not exists automacao_parado_disparo (
  automacao_id uuid not null references automacao(id) on delete cascade,
  lead_id      uuid not null references lead(id) on delete cascade,
  etapa_desde  timestamptz not null,
  disparado_em timestamptz not null default now(),
  primary key (automacao_id, lead_id, etapa_desde)
);
comment on table automacao_parado_disparo is 'Guarda do gatilho "parado na coluna": a mesma estadia (etapa_desde) só dispara uma vez por automação.';

-- =============================================================================
-- Quem causou a mudança (GUCs postos pela RPC automacao_mexer_no_lead)
--   recria.ator = 'automacao' | '' ; recria.automacao = {"automacao_id","execucao_id","profundidade"}
-- =============================================================================
create or replace function fn_automacao_ator() returns jsonb
language plpgsql stable set search_path = public, pg_temp as $$
declare
  v_ator text := coalesce(current_setting('recria.ator', true), '');
  v_auto jsonb;
  v_uid  uuid;
begin
  if v_ator = 'automacao' then
    v_auto := coalesce(nullif(current_setting('recria.automacao', true), '')::jsonb, '{}'::jsonb);
    return jsonb_build_object(
      'ator', 'automacao',
      'ator_usuario_id', null,
      'origem_automacao_id', v_auto ->> 'automacao_id',
      'origem_execucao_id', v_auto ->> 'execucao_id',
      'profundidade', coalesce((v_auto ->> 'profundidade')::integer, 0));
  end if;
  v_uid := auth.uid();
  if v_uid is not null then
    return jsonb_build_object('ator', 'usuario', 'ator_usuario_id', v_uid, 'profundidade', 0);
  end if;
  return jsonb_build_object('ator', 'sistema', 'ator_usuario_id', null, 'profundidade', 0);
end $$;
comment on function fn_automacao_ator() is 'Ator do evento da fila: automacao (GUC recria.ator), usuario (auth.uid()) ou sistema.';

-- =============================================================================
-- Captura: lead → fila
-- =============================================================================
create or replace function fn_lead_para_fila() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_tipos     text[] := '{}';
  v_mudou     text[] := '{}';
  v_ator      jsonb;
  v_dados     jsonb;
  v_de_nome   text;
  v_para_nome text;
  v_para_tipo text;
begin
  -- Caminho rápido, fora do bloco de exceção (sem subtransação).
  if coalesce(current_setting('recria.automacao_ignorar', true), '') <> '' then
    return null;
  end if;
  -- Sem sessão (seed, SQL direto no painel) e sem ator declarado: nada vai para a fila.
  if coalesce(current_setting('request.jwt.claims', true), '') = ''
     and coalesce(current_setting('recria.ator', true), '') = '' then
    return null;
  end if;

  if tg_op = 'INSERT' then
    v_tipos := array['lead_criado'];
  else
    if new.etapa_id is distinct from old.etapa_id or new.funil_id is distinct from old.funil_id then
      v_mudou := v_mudou || 'coluna'::text;
      v_tipos := v_tipos || 'lead_mudou_coluna'::text;
    end if;
    if new.funil_id is distinct from old.funil_id then
      v_mudou := v_mudou || 'funil'::text;
    end if;
    if new.responsavel_id is distinct from old.responsavel_id then
      v_mudou := v_mudou || 'responsavel'::text;
      v_tipos := v_tipos || 'responsavel_mudou'::text;
    end if;
    if cardinality(v_mudou) = 0 then
      return null;
    end if;
  end if;

  if not exists (select 1 from automacao a
                  where a.empresa_id = new.empresa_id
                    and a.status = 'ativa' and a.excluida_em is null
                    and a.gatilho_tipo = any (v_tipos)) then
    return null;
  end if;
  if not coalesce((select c.captura_ligada from automacao_controle c where c.id), false) then
    return null;
  end if;

  begin
    v_ator := fn_automacao_ator();
    if tg_op = 'INSERT' then
      select e.nome into v_para_nome from etapa e where e.id = new.etapa_id;
      v_dados := jsonb_build_object(
        'funil_id', new.funil_id,
        'etapa_id', new.etapa_id,
        'etapa_nome', v_para_nome,
        'origem', new.origem,
        'responsavel_id', new.responsavel_id);
    else
      if 'coluna' = any (v_mudou) then
        select e.nome into v_de_nome from etapa e where e.id = old.etapa_id;
        select e.nome, e.tipo into v_para_nome, v_para_tipo from etapa e where e.id = new.etapa_id;
      end if;
      v_dados := jsonb_build_object(
        'mudou', to_jsonb(v_mudou),
        'etapa', case when 'coluna' = any (v_mudou)
                      then jsonb_build_object('de_id', old.etapa_id, 'para_id', new.etapa_id,
                                              'de_nome', v_de_nome, 'para_nome', v_para_nome, 'para_tipo', v_para_tipo) end,
        'funil', case when 'coluna' = any (v_mudou)
                      then jsonb_build_object('de', old.funil_id, 'para', new.funil_id) end,
        'responsavel', case when 'responsavel' = any (v_mudou)
                            then jsonb_build_object('de', old.responsavel_id, 'para', new.responsavel_id,
                                                    'tipo', case when old.responsavel_id is null then 'assumido'
                                                                 when new.responsavel_id is null then 'liberado'
                                                                 else 'transferido' end) end);
    end if;

    insert into automacao_evento
      (empresa_id, lead_id, tipo, dados, ator, ator_usuario_id, origem_automacao_id, origem_execucao_id, profundidade)
    values
      (new.empresa_id, new.id, case when tg_op = 'INSERT' then 'lead_criado' else 'lead_alterado' end, v_dados,
       v_ator ->> 'ator', (v_ator ->> 'ator_usuario_id')::uuid, (v_ator ->> 'origem_automacao_id')::uuid,
       (v_ator ->> 'origem_execucao_id')::uuid, coalesce((v_ator ->> 'profundidade')::smallint, 0));
  exception when others then
    raise warning 'fn_lead_para_fila: o evento do lead % não foi para a fila: % (%)', new.id, sqlerrm, sqlstate;
  end;
  return null;
end $$;
comment on function fn_lead_para_fila() is 'AFTER em lead: insert → lead_criado; update de etapa_id/funil_id/responsavel_id → lead_alterado com dados.mudou e dados.etapa. Nunca derruba a escrita.';

-- zz_: rodam por último (ordem alfabética), depois do histórico do CRM
drop trigger if exists zz_automacao_lead_ins on lead;
create trigger zz_automacao_lead_ins after insert on lead
  for each row execute function fn_lead_para_fila();
drop trigger if exists zz_automacao_lead_upd on lead;
create trigger zz_automacao_lead_upd after update of etapa_id, funil_id, responsavel_id on lead
  for each row
  when (old.etapa_id is distinct from new.etapa_id
        or old.funil_id is distinct from new.funil_id
        or old.responsavel_id is distinct from new.responsavel_id)
  execute function fn_lead_para_fila();

-- =============================================================================
-- Captura: compromisso (0003) → fila, com evento marcado | realizado | faltou | cancelado
-- =============================================================================
create or replace function fn_compromisso_para_fila() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_evento text;
  v_ator   jsonb;
begin
  if coalesce(current_setting('recria.automacao_ignorar', true), '') <> '' then
    return null;
  end if;
  if coalesce(current_setting('request.jwt.claims', true), '') = ''
     and coalesce(current_setting('recria.ator', true), '') = '' then
    return null;
  end if;
  if new.lead_id is null then
    return null;
  end if;

  if tg_op = 'INSERT' then
    v_evento := case when new.status in ('agendado', 'confirmado') then 'marcado' end;
  elsif new.status is distinct from old.status then
    v_evento := case new.status
                  when 'realizado' then 'realizado'
                  when 'faltou' then 'faltou'
                  when 'cancelado' then 'cancelado'
                end;
  end if;
  if v_evento is null then
    return null;
  end if;

  if not exists (select 1 from automacao a
                  where a.empresa_id = new.empresa_id
                    and a.status = 'ativa' and a.excluida_em is null
                    and a.gatilho_tipo = 'agendamento') then
    return null;
  end if;
  if not coalesce((select c.captura_ligada from automacao_controle c where c.id), false) then
    return null;
  end if;

  begin
    v_ator := fn_automacao_ator();
    insert into automacao_evento
      (empresa_id, lead_id, tipo, dados, ator, ator_usuario_id, origem_automacao_id, origem_execucao_id, profundidade)
    values
      (new.empresa_id, new.lead_id, 'agendamento',
       jsonb_build_object('compromisso_id', new.id, 'evento', v_evento, 'inicio_em', new.inicio_em,
                          -- título é texto livre: cortado para o evento caber (dados ≤ 8 KB)
                          'titulo', left(new.titulo, 300), 'responsavel_id', new.responsavel_id),
       v_ator ->> 'ator', (v_ator ->> 'ator_usuario_id')::uuid, (v_ator ->> 'origem_automacao_id')::uuid,
       (v_ator ->> 'origem_execucao_id')::uuid, coalesce((v_ator ->> 'profundidade')::smallint, 0));
  exception when others then
    raise warning 'fn_compromisso_para_fila: o evento do compromisso % não foi para a fila: % (%)', new.id, sqlerrm, sqlstate;
  end;
  return null;
end $$;
comment on function fn_compromisso_para_fila() is 'AFTER em compromisso: insert → agendamento/marcado; mudança de status → realizado | faltou | cancelado.';

do $$
begin
  if to_regclass('public.compromisso') is not null then
    execute 'drop trigger if exists zz_automacao_compromisso_ins on compromisso';
    execute 'create trigger zz_automacao_compromisso_ins after insert on compromisso for each row execute function fn_compromisso_para_fila()';
    execute 'drop trigger if exists zz_automacao_compromisso_upd on compromisso';
    execute 'create trigger zz_automacao_compromisso_upd after update of status on compromisso for each row '
         || 'when (old.status is distinct from new.status) execute function fn_compromisso_para_fila()';
  else
    raise notice '0005_automacoes: tabela compromisso ausente (0003); o gatilho agendamento não foi criado';
  end if;
end $$;

-- =============================================================================
-- RPCs do executor (service role): reivindicar com SKIP LOCKED + lease de 2 min
-- (cópia de schema.sql l. 9891–9980 com os nomes daqui)
-- =============================================================================
create or replace function automacao_pegar_eventos(p_limite integer default 50)
returns setof automacao_evento
language sql security definer set search_path = public, pg_temp as $$
  update automacao_evento e
     set status       = 'processando',
         tentativas   = e.tentativas + 1,
         locked_until = now() + interval '2 minutes'
   where e.id in (
           select q.id
             from automacao_evento q
            where q.id in (
                    -- a cabeça da fila de cada lead, em ordem
                    select distinct on (c.lead_id) c.id
                      from automacao_evento c
                     where c.status in ('pendente', 'processando')
                     order by c.lead_id, c.id
                  )
              and ((q.status = 'pendente' and q.disponivel_em <= now())
                   or (q.status = 'processando' and (q.locked_until is null or q.locked_until < now())))
            order by q.id
            limit greatest(1, least(coalesce(p_limite, 50), 200))
              for update skip locked
         )
  returning e.*;
$$;
comment on function automacao_pegar_eventos(integer) is 'Reivindica até p_limite eventos (um por lead) por 2 minutos. SKIP LOCKED: vários executores não pegam o mesmo.';

create or replace function automacao_pegar_execucoes(p_limite integer default 20)
returns setof automacao_execucao
language sql security definer set search_path = public, pg_temp as $$
  update automacao_execucao x
     set locked_until = now() + interval '2 minutes'
   where x.id in (
           select q.id
             from automacao_execucao q
            where q.id in (
                    select distinct on (v.lead_id) v.id
                      from automacao_execucao v
                      join automacao a on a.id = v.automacao_id
                     where v.status in ('em_andamento', 'esperando')
                       and v.proximo_em <= now()
                       and (v.locked_until is null or v.locked_until < now())
                       and a.status = 'ativa'
                       and a.excluida_em is null
                       and not exists (
                             select 1 from automacao_execucao o
                              where o.lead_id = v.lead_id
                                and o.id <> v.id
                                and o.status in ('em_andamento', 'esperando')
                                and o.locked_until >= now())
                     order by v.lead_id, v.proximo_em, v.id
                  )
              and q.status in ('em_andamento', 'esperando')
              and q.proximo_em <= now()
              and (q.locked_until is null or q.locked_until < now())
            order by q.proximo_em, q.id
            limit greatest(1, least(coalesce(p_limite, 20), 200))
              for update skip locked
         )
  returning x.*;
$$;
comment on function automacao_pegar_execucoes(integer) is 'Reivindica até p_limite execuções vencidas (uma por lead, só de automação ativa) por 2 minutos.';

-- "Parado na coluna": a varredura é do banco. Um disparo por estadia (etapa_desde),
-- só para quem completou o tempo DEPOIS de a automação ser ativada.
create or replace function automacao_varrer_parados(p_limite integer default 500)
returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_ctrl  automacao_controle%rowtype;
  v_lim   integer := greatest(1, least(coalesce(p_limite, 500), 5000));
  v_a     record;
  v_g     jsonb;
  v_funil uuid;
  v_min   integer;
  v_n     integer;
  v_total integer := 0;
begin
  select * into v_ctrl from automacao_controle c where c.id;
  if not found or not v_ctrl.captura_ligada then
    return 0;
  end if;

  for v_a in
    select x.id, x.empresa_id, x.definicao, coalesce(x.ativada_em, x.status_em) as desde
      from automacao x
     where x.status = 'ativa' and x.excluida_em is null
       and x.gatilho_tipo = 'parado_na_coluna'
     order by x.id
  loop
    v_g := v_a.definicao -> 'gatilho';
    begin
      v_funil := nullif(v_g ->> 'funil_id', '')::uuid;
      v_min := (v_g ->> 'quantidade')::integer
               * case v_g ->> 'unidade' when 'horas' then 60 when 'dias' then 1440 end;
    exception when others then
      raise warning 'automacao_varrer_parados: definição inválida na automação %: %', v_a.id, sqlerrm;
      continue;
    end;
    if v_min is null or v_min < 1 then
      continue;
    end if;

    with etapas as (
      select e.id, e.nome
        from etapa e
       where e.empresa_id = v_a.empresa_id
         and (v_funil is null or e.funil_id = v_funil)
         and e.id::text in (select jsonb_array_elements_text(
                              case when jsonb_typeof(v_g -> 'etapas') = 'array' then v_g -> 'etapas' else '[]'::jsonb end))
    ), candidatos as materialized (
      select l.id as lead_id, l.etapa_desde, l.etapa_id, l.funil_id, e.nome as etapa_nome
        from lead l
        join etapas e on e.id = l.etapa_id
       where l.empresa_id = v_a.empresa_id
         and l.status = 'ativo'
         and l.etapa_desde is not null
         and l.etapa_desde + make_interval(mins => v_min) <= now()
         and l.etapa_desde + make_interval(mins => v_min) >= v_a.desde
         and not exists (select 1 from automacao_parado_disparo d
                          where d.automacao_id = v_a.id and d.lead_id = l.id and d.etapa_desde = l.etapa_desde)
       order by l.etapa_desde, l.id
       limit v_lim
    ), novos as (
      insert into automacao_parado_disparo (automacao_id, lead_id, etapa_desde)
      select v_a.id, c.lead_id, c.etapa_desde from candidatos c
      on conflict do nothing
      returning lead_id, etapa_desde
    )
    insert into automacao_evento (empresa_id, lead_id, tipo, automacao_id, dados, ator, profundidade)
    select v_a.empresa_id, n.lead_id, 'parado_na_coluna', v_a.id,
           jsonb_build_object('automacao_id', v_a.id, 'funil_id', c.funil_id, 'etapa_id', c.etapa_id,
                              'etapa_nome', c.etapa_nome, 'etapa_desde', n.etapa_desde),
           'sistema', 0
      from novos n
      join candidatos c on c.lead_id = n.lead_id
     order by n.etapa_desde, n.lead_id;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  return v_total;
end $$;
comment on function automacao_varrer_parados(integer) is 'Enfileira parado_na_coluna para leads que completaram o tempo da regra (um disparo por estadia). Devolve quantos.';

-- =============================================================================
-- RPC: mexer no lead em nome da automação (mover, trocar responsável).
-- Trava o lead, confere "ainda está como eu li" (p_esperado), põe os GUCs que o
-- gatilho de captura lê (ator automacao, profundidade + 1) e aplica o patch.
-- =============================================================================
create or replace function automacao_mexer_no_lead(
  p_empresa_id   uuid,
  p_lead_id      uuid,
  p_automacao_id uuid,
  p_execucao_id  uuid,
  p_passo        integer,
  p_profundidade integer,
  p_patch        jsonb,
  p_esperado     jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_lead  lead%rowtype;
  v_etapa etapa%rowtype;
  v_resp  uuid;
begin
  select * into v_lead from lead l where l.id = p_lead_id and l.empresa_id = p_empresa_id for update;
  if not found then
    return jsonb_build_object('aplicado', false, 'motivo', 'lead_sumiu');
  end if;
  if p_esperado ? 'etapa_id' and (p_esperado ->> 'etapa_id')::uuid is distinct from v_lead.etapa_id then
    return jsonb_build_object('aplicado', false, 'motivo', 'mudou_no_meio');
  end if;
  if p_esperado ? 'responsavel_id' and (p_esperado ->> 'responsavel_id')::uuid is distinct from v_lead.responsavel_id then
    return jsonb_build_object('aplicado', false, 'motivo', 'mudou_no_meio');
  end if;

  perform set_config('recria.ator', 'automacao', true);
  perform set_config('recria.automacao', jsonb_build_object(
    'automacao_id', p_automacao_id, 'execucao_id', p_execucao_id, 'passo', p_passo,
    'profundidade', coalesce(p_profundidade, 0) + 1)::text, true);

  if p_patch ? 'etapa_id' then
    select * into v_etapa from etapa e where e.id = (p_patch ->> 'etapa_id')::uuid and e.empresa_id = p_empresa_id;
    if not found then
      return jsonb_build_object('aplicado', false, 'motivo', 'destino_invalido');
    end if;
    update lead l
       set etapa_id = v_etapa.id, funil_id = v_etapa.funil_id, etapa_desde = now()
     where l.id = p_lead_id;
  end if;

  if p_patch ? 'responsavel_id' then
    v_resp := nullif(p_patch ->> 'responsavel_id', '')::uuid;
    if v_resp is not null and not exists (select 1 from usuario u where u.id = v_resp and u.empresa_id = p_empresa_id and u.ativo) then
      return jsonb_build_object('aplicado', false, 'motivo', 'destino_invalido');
    end if;
    update lead l set responsavel_id = v_resp where l.id = p_lead_id;
  end if;

  return jsonb_build_object('aplicado', true);
end $$;
comment on function automacao_mexer_no_lead(uuid, uuid, uuid, uuid, integer, integer, jsonb, jsonb) is 'Mover lead / trocar responsável em nome da automação, com guarda contra mudança no meio e GUC recria.ator = automacao.';

-- =============================================================================
-- RPCs da tela (chamadas pelo servidor com a service role, depois de conferir o usuário)
-- =============================================================================
create or replace function automacao_salvar(
  p_empresa_id       uuid,
  p_id               uuid,
  p_usuario_id       uuid,
  p_dados            jsonb,
  p_versao_esperada  integer default null,
  p_em_andamento     text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_dados      jsonb := coalesce(p_dados, '{}'::jsonb);
  v_row        automacao%rowtype;
  v_def        jsonb;
  v_status     text;
  v_mudou_def  boolean := false;
  v_mudou_gat  boolean := false;
  v_canceladas integer := 0;
begin
  if p_empresa_id is null then
    raise exception 'automacao_salvar: p_empresa_id é obrigatório' using errcode = '22023';
  end if;
  if jsonb_typeof(v_dados) <> 'object' then
    raise exception 'automacao_salvar: p_dados precisa ser um objeto' using errcode = '22023';
  end if;
  if p_em_andamento is not null and p_em_andamento not in ('continuar', 'cancelar') then
    raise exception 'automacao_salvar: p_em_andamento é continuar ou cancelar' using errcode = '22023';
  end if;
  if v_dados ? 'definicao' and jsonb_typeof(v_dados -> 'definicao') is distinct from 'object' then
    raise exception 'automacao_salvar: definicao precisa ser um objeto' using errcode = '22023';
  end if;

  -- ── Criar ──
  if p_id is null then
    v_def := v_dados -> 'definicao';
    if v_def is null then
      raise exception 'automacao_salvar: definicao é obrigatória ao criar' using errcode = '22023';
    end if;
    v_status := coalesce(v_dados ->> 'status', 'rascunho');
    if v_status <> 'rascunho' and (v_def -> 'gatilho' ->> 'tipo') is null then
      return jsonb_build_object('ok', false, 'codigo', 'SEM_GATILHO');
    end if;
    insert into automacao
      (empresa_id, nome, descricao, status, status_em, ativada_em, gatilho_tipo, definicao, versao, criado_por, atualizado_por)
    values
      (p_empresa_id, btrim(v_dados ->> 'nome'), v_dados ->> 'descricao', v_status, now(),
       case when v_status = 'ativa' then now() end,
       v_def -> 'gatilho' ->> 'tipo', v_def, 1, p_usuario_id, p_usuario_id)
    returning * into v_row;

    insert into automacao_versao (automacao_id, versao, empresa_id, nome, definicao, salva_por)
    values (v_row.id, 1, p_empresa_id, v_row.nome, v_def, p_usuario_id);

    return jsonb_build_object('ok', true, 'automacao', to_jsonb(v_row), 'canceladas', 0);
  end if;

  -- ── Editar ──
  select * into v_row
    from automacao a
   where a.id = p_id and a.empresa_id = p_empresa_id and a.excluida_em is null
     for update;
  if not found then
    return jsonb_build_object('ok', false, 'codigo', 'NAO_ENCONTRADA');
  end if;
  if p_versao_esperada is not null and v_row.versao <> p_versao_esperada then
    return jsonb_build_object('ok', false, 'codigo', 'VERSAO', 'automacao', to_jsonb(v_row));
  end if;

  v_def := case when v_dados ? 'definicao' then v_dados -> 'definicao' else v_row.definicao end;
  v_mudou_def := v_def is distinct from v_row.definicao;
  v_mudou_gat := coalesce((v_dados ->> 'mudou_gatilho')::boolean, false)
                 or (v_def -> 'gatilho') is distinct from (v_row.definicao -> 'gatilho');
  v_status := case when v_dados ? 'status' then v_dados ->> 'status' else v_row.status end;
  if v_status <> 'rascunho' and (v_def -> 'gatilho' ->> 'tipo') is null then
    return jsonb_build_object('ok', false, 'codigo', 'SEM_GATILHO', 'automacao', to_jsonb(v_row));
  end if;

  update automacao a
     set nome           = case when v_dados ? 'nome' then btrim(v_dados ->> 'nome') else a.nome end,
         descricao      = case when v_dados ? 'descricao' then v_dados ->> 'descricao' else a.descricao end,
         definicao      = v_def,
         gatilho_tipo   = v_def -> 'gatilho' ->> 'tipo',
         status         = v_status,
         status_em      = case when v_status is distinct from a.status then now() else a.status_em end,
         status_motivo  = case when v_status is distinct from a.status then null else a.status_motivo end,
         -- Ativou agora, ou mexeu no gatilho de uma ativa: o "parado" conta daqui.
         ativada_em     = case when v_status = 'ativa' and (a.status <> 'ativa' or v_mudou_gat) then now() else a.ativada_em end,
         versao         = a.versao + case when v_mudou_def then 1 else 0 end,
         atualizado_por = p_usuario_id
   where a.id = p_id
  returning * into v_row;

  if v_mudou_def then
    insert into automacao_versao (automacao_id, versao, empresa_id, nome, definicao, salva_por)
    values (v_row.id, v_row.versao, v_row.empresa_id, v_row.nome, v_row.definicao, p_usuario_id);
  end if;

  if p_em_andamento = 'cancelar' then
    update automacao_execucao x
       set status = 'cancelada', motivo = 'Automação editada',
           terminada_em = now(), atualizada_em = now(), locked_until = null
     where x.automacao_id = p_id and x.status in ('em_andamento', 'esperando');
    get diagnostics v_canceladas = row_count;
  end if;

  return jsonb_build_object('ok', true, 'automacao', to_jsonb(v_row), 'canceladas', v_canceladas);
end $$;
comment on function automacao_salvar(uuid, uuid, uuid, jsonb, integer, text) is 'Cria ou edita a automação; toda mudança de definição vira uma versão nova em automacao_versao.';

create or replace function automacao_mudar_status(
  p_empresa_id uuid,
  p_id         uuid,
  p_usuario_id uuid,
  p_status     text,
  p_motivo     text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_row automacao%rowtype;
begin
  if p_status is null or p_status not in ('ativa', 'pausada', 'pausada_pelo_sistema') then
    raise exception 'automacao_mudar_status: status é ativa, pausada ou pausada_pelo_sistema' using errcode = '22023';
  end if;

  select * into v_row
    from automacao a
   where a.id = p_id and a.empresa_id = p_empresa_id and a.excluida_em is null
     for update;
  if not found then
    return jsonb_build_object('ok', false, 'codigo', 'NAO_ENCONTRADA');
  end if;
  if v_row.gatilho_tipo is null then
    return jsonb_build_object('ok', false, 'codigo', 'SEM_GATILHO', 'automacao', to_jsonb(v_row));
  end if;
  if p_status = 'pausada_pelo_sistema' and v_row.status <> 'ativa' then
    return jsonb_build_object('ok', false, 'codigo', 'NAO_ATIVA', 'automacao', to_jsonb(v_row));
  end if;

  update automacao a
     set status         = p_status,
         status_em      = case when a.status is distinct from p_status then now() else a.status_em end,
         status_motivo  = case when p_status = 'ativa' then null else left(nullif(btrim(p_motivo), ''), 300) end,
         ativada_em     = case when p_status = 'ativa' and a.status <> 'ativa' then now() else a.ativada_em end,
         atualizado_por = p_usuario_id
   where a.id = p_id
  returning * into v_row;

  return jsonb_build_object('ok', true, 'automacao', to_jsonb(v_row));
end $$;
comment on function automacao_mudar_status(uuid, uuid, uuid, text, text) is 'Ativa, pausa ou (motor) pausa pelo sistema com motivo.';

create or replace function automacao_apagar(p_empresa_id uuid, p_id uuid, p_usuario_id uuid)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_canceladas integer := 0;
begin
  update automacao a
     set excluida_em = now(), excluida_por = p_usuario_id, atualizado_por = p_usuario_id
   where a.id = p_id and a.empresa_id = p_empresa_id and a.excluida_em is null;
  if not found then
    return jsonb_build_object('ok', false, 'codigo', 'NAO_ENCONTRADA');
  end if;
  update automacao_execucao x
     set status = 'cancelada', motivo = 'Automação apagada', terminada_em = now(), atualizada_em = now(), locked_until = null
   where x.automacao_id = p_id and x.status in ('em_andamento', 'esperando');
  get diagnostics v_canceladas = row_count;
  return jsonb_build_object('ok', true, 'canceladas', v_canceladas);
end $$;
comment on function automacao_apagar(uuid, uuid, uuid) is 'Exclusão lógica; cancela o que estava no meio. A limpeza apaga de verdade depois de 90 dias.';

-- Modo simulação ⇄ real: só admin (ou o servidor com a service role).
create or replace function automacao_controle_mudar_modo(p_modo text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_row automacao_controle%rowtype;
begin
  if p_modo is null or p_modo not in ('simulacao', 'real') then
    raise exception 'automacao_controle_mudar_modo: modo é simulacao ou real' using errcode = '22023';
  end if;
  if not (coalesce(auth.role(), '') = 'service_role' or fn_eh_admin()) then
    raise exception 'só o admin muda o modo das automações' using errcode = '42501';
  end if;
  update automacao_controle c
     set modo = p_modo, atualizado_em = now()
   where c.id
  returning * into v_row;
  return jsonb_build_object('ok', true, 'modo', v_row.modo);
end $$;
comment on function automacao_controle_mudar_modo(text) is 'Admin: alterna o motor entre simulacao (só prévia) e real.';

-- =============================================================================
-- Limpeza (pg_cron recria-limpeza, 0007): descartes > 14 dias, eventos processados
-- > 30 dias, prévias > 30 dias, execuções terminadas > 180 dias, apagadas > 90 dias.
-- =============================================================================
create or replace function automacao_limpeza() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_lote integer := 5000;
  v_n    integer;
begin
  for i in 1..10 loop
    delete from automacao_evento e
     where e.id in (select q.id from automacao_evento q
                     where q.status in ('processado', 'ignorado', 'erro')
                       and q.ocorrido_em < now() - interval '30 days'
                     limit v_lote);
    get diagnostics v_n = row_count;
    exit when v_n < v_lote;
  end loop;

  for i in 1..10 loop
    delete from automacao_descarte d
     where d.id in (select q.id from automacao_descarte q
                     where q.criado_em < now() - interval '14 days'
                     limit v_lote);
    get diagnostics v_n = row_count;
    exit when v_n < v_lote;
  end loop;

  for i in 1..10 loop
    update automacao_execucao_passo p
       set resultado = p.resultado - 'previa'
     where p.id in (select q.id from automacao_execucao_passo q
                     where q.resultado ? 'previa'
                       and q.iniciado_em < now() - interval '30 days'
                     limit v_lote);
    get diagnostics v_n = row_count;
    exit when v_n < v_lote;
  end loop;

  for i in 1..10 loop
    delete from automacao_execucao x
     where x.id in (select q.id from automacao_execucao q
                     where q.status in ('concluida', 'falhou', 'cancelada', 'simulada')
                       and coalesce(q.terminada_em, q.atualizada_em) < now() - interval '180 days'
                     limit v_lote);
    get diagnostics v_n = row_count;
    exit when v_n < v_lote;
  end loop;

  delete from automacao a
   where a.excluida_em is not null and a.excluida_em < now() - interval '90 days';

  -- O lead saiu da coluna (etapa_desde mudou): o disparo daquela estadia não serve mais.
  delete from automacao_parado_disparo d
   using lead l
   where l.id = d.lead_id
     and l.etapa_desde is distinct from d.etapa_desde;
end $$;
comment on function automacao_limpeza() is 'pg_cron recria-limpeza (15 3 * * *): apaga o que o histórico não precisa mais.';

-- =============================================================================
-- RLS e grants: leitura por empresa; escrita só pelas RPCs
-- =============================================================================
alter table automacao enable row level security;
alter table automacao_versao enable row level security;
alter table automacao_evento enable row level security;
alter table automacao_execucao enable row level security;
alter table automacao_execucao_passo enable row level security;
alter table automacao_descarte enable row level security;
alter table automacao_controle enable row level security;
alter table automacao_parado_disparo enable row level security;

revoke all on automacao, automacao_versao, automacao_evento, automacao_execucao, automacao_execucao_passo,
              automacao_descarte, automacao_controle, automacao_parado_disparo
  from anon, authenticated;
revoke all on sequence automacao_evento_id_seq, automacao_execucao_passo_id_seq from anon, authenticated;

grant select on automacao, automacao_versao, automacao_evento, automacao_execucao, automacao_execucao_passo,
                automacao_descarte, automacao_controle
  to authenticated;

drop policy if exists automacao_empresa_ler on automacao;
create policy automacao_empresa_ler on automacao for select to authenticated
  using (empresa_id = fn_empresa_atual());
drop policy if exists automacao_versao_empresa_ler on automacao_versao;
create policy automacao_versao_empresa_ler on automacao_versao for select to authenticated
  using (empresa_id = fn_empresa_atual());
drop policy if exists automacao_evento_empresa_ler on automacao_evento;
create policy automacao_evento_empresa_ler on automacao_evento for select to authenticated
  using (empresa_id = fn_empresa_atual());
drop policy if exists automacao_execucao_empresa_ler on automacao_execucao;
create policy automacao_execucao_empresa_ler on automacao_execucao for select to authenticated
  using (empresa_id = fn_empresa_atual());
drop policy if exists automacao_execucao_passo_empresa_ler on automacao_execucao_passo;
create policy automacao_execucao_passo_empresa_ler on automacao_execucao_passo for select to authenticated
  using (empresa_id = fn_empresa_atual());
drop policy if exists automacao_descarte_empresa_ler on automacao_descarte;
create policy automacao_descarte_empresa_ler on automacao_descarte for select to authenticated
  using (empresa_id = fn_empresa_atual());
-- o interruptor é único (a empresa também): todo usuário logado lê
drop policy if exists automacao_controle_ler on automacao_controle;
create policy automacao_controle_ler on automacao_controle for select to authenticated
  using (true);

-- Funções: nada para public e anon; as do executor só para a service role
revoke execute on function fn_automacao_versao_imutavel() from public, anon, authenticated;
revoke execute on function fn_automacao_ator() from public, anon;
revoke execute on function fn_lead_para_fila() from public, anon, authenticated;
revoke execute on function fn_compromisso_para_fila() from public, anon, authenticated;
revoke execute on function automacao_pegar_eventos(integer) from public, anon, authenticated;
revoke execute on function automacao_pegar_execucoes(integer) from public, anon, authenticated;
revoke execute on function automacao_varrer_parados(integer) from public, anon, authenticated;
revoke execute on function automacao_mexer_no_lead(uuid, uuid, uuid, uuid, integer, integer, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function automacao_salvar(uuid, uuid, uuid, jsonb, integer, text) from public, anon, authenticated;
revoke execute on function automacao_mudar_status(uuid, uuid, uuid, text, text) from public, anon, authenticated;
revoke execute on function automacao_apagar(uuid, uuid, uuid) from public, anon, authenticated;
revoke execute on function automacao_limpeza() from public, anon, authenticated;
revoke execute on function automacao_controle_mudar_modo(text) from public, anon;
grant execute on function automacao_pegar_eventos(integer) to service_role;
grant execute on function automacao_pegar_execucoes(integer) to service_role;
grant execute on function automacao_varrer_parados(integer) to service_role;
grant execute on function automacao_mexer_no_lead(uuid, uuid, uuid, uuid, integer, integer, jsonb, jsonb) to service_role;
grant execute on function automacao_salvar(uuid, uuid, uuid, jsonb, integer, text) to service_role;
grant execute on function automacao_mudar_status(uuid, uuid, uuid, text, text) to service_role;
grant execute on function automacao_apagar(uuid, uuid, uuid) to service_role;
grant execute on function automacao_limpeza() to service_role;
grant execute on function automacao_controle_mudar_modo(text) to authenticated, service_role;
