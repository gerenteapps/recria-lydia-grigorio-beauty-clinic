-- =============================================================================
-- 0006_assinaturas.sql · Módulo Assinaturas (AbacatePay v2 na conta do próprio usuário)
-- Depende da 0001_base (empresa, usuario, fn_empresa_atual(), fn_eh_admin(),
-- fn_tocar_atualizado_em()) e da 0002_crm (lead). Rodar uma vez, como postgres.
--
-- O que entra: plano (produto com ciclo na AbacatePay), cliente (cust_…), assinatura
-- (bill_… do checkout e subs_… depois do 1º pagamento), cobranca (uma por pagamento,
-- idempotente por abacatepay_id), abacatepay_evento (webhook cru, idempotente por id
-- do evento), as views v_mrr e v_receita_mensal (security_invoker: respeitam a RLS) e
-- as RPCs da chave secreta: registrar_evento_abacatepay, registrar_pagamento,
-- ativar_assinatura, cancelar_assinatura, aplicar_evento_assinatura e
-- conciliar_assinaturas. Quem está logado lê tudo da sua empresa; escreve plano (só
-- admin), cliente e a linha inicial da assinatura; cobranca e abacatepay_evento só
-- nascem pelas RPCs; os campos da AbacatePay na assinatura só a chave secreta grava.
-- =============================================================================

-- =============================================================================
-- Tabelas
-- =============================================================================
create table plano (
  id                     uuid primary key default gen_random_uuid(),
  empresa_id             uuid not null default fn_empresa_atual() references empresa(id) on delete cascade,
  nome                   text not null check (char_length(nome) between 2 and 60),
  descricao              text check (descricao is null or char_length(descricao) <= 200),
  preco_centavos         integer not null check (preco_centavos >= 100),
  periodicidade          text not null check (periodicidade in ('mensal', 'anual')),
  ativo                  boolean not null default true,
  abacatepay_produto_id  text check (abacatepay_produto_id is null or abacatepay_produto_id ~ '^[A-Za-z0-9_-]{3,80}$'),
  criado_em              timestamptz not null default now(),
  atualizado_em          timestamptz not null default now()
);
comment on table plano is 'Oferta vendida pelo sistema: vira um produto com cycle na AbacatePay (abacatepay_produto_id = prod_…).';
create index ix_plano_empresa on plano (empresa_id, ativo);
create unique index ux_plano_produto on plano (abacatepay_produto_id) where abacatepay_produto_id is not null;

create table cliente (
  id                     uuid primary key default gen_random_uuid(),
  empresa_id             uuid not null default fn_empresa_atual() references empresa(id) on delete cascade,
  nome                   text not null check (char_length(nome) between 2 and 120),
  email                  text check (email is null or (email = lower(email) and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$' and char_length(email) <= 254)),
  telefone               text check (telefone is null or telefone ~ '^\+?[0-9]{8,15}$'),
  documento              text check (documento is null or documento ~ '^[0-9]{11}$|^[0-9]{14}$'),
  lead_id                uuid references lead(id) on delete set null,
  abacatepay_cliente_id  text check (abacatepay_cliente_id is null or abacatepay_cliente_id ~ '^[A-Za-z0-9_-]{3,80}$'),
  criado_em              timestamptz not null default now(),
  atualizado_em          timestamptz not null default now()
);
comment on table cliente is 'Quem paga. A AbacatePay faz upsert por taxId → email → cellphone e não tem externalId: guardamos o cust_ aqui.';
create index ix_cliente_empresa_nome on cliente (empresa_id, nome);
create unique index ux_cliente_email on cliente (empresa_id, email) where email is not null;
create index ix_cliente_lead on cliente (lead_id) where lead_id is not null;

create table assinatura (
  id                        uuid primary key default gen_random_uuid(),
  empresa_id                uuid not null default fn_empresa_atual() references empresa(id) on delete cascade,
  cliente_id                uuid not null references cliente(id) on delete restrict,
  plano_id                  uuid not null references plano(id) on delete restrict,
  status                    text not null default 'pendente' check (status in ('pendente', 'ativa', 'atrasada', 'cancelada', 'encerrada')),
  abacatepay_checkout_id    text check (abacatepay_checkout_id is null or abacatepay_checkout_id ~ '^[A-Za-z0-9_-]{3,80}$'),      -- bill_… devolvido por subscriptions/create
  abacatepay_assinatura_id  text check (abacatepay_assinatura_id is null or abacatepay_assinatura_id ~ '^[A-Za-z0-9_-]{3,80}$'),  -- subs_… que nasce após o 1º pagamento
  url_pagamento             text check (url_pagamento is null or char_length(url_pagamento) <= 500),
  inicio_em                 timestamptz,
  proxima_cobranca_em       timestamptz,
  cancelada_em              timestamptz,
  cancel_policy             text check (cancel_policy is null or cancel_policy in ('NOW', 'NEXT_CYCLE')),
  criado_em                 timestamptz not null default now(),
  atualizado_em             timestamptz not null default now()
);
comment on table assinatura is 'Uma assinatura por cliente × plano. pendente até o 1º pagamento; NEXT_CYCLE mantém o acesso até proxima_cobranca_em e então vira encerrada.';
create index ix_assinatura_empresa_status on assinatura (empresa_id, status);
create index ix_assinatura_cliente on assinatura (cliente_id);
create index ix_assinatura_proxima on assinatura (proxima_cobranca_em) where status in ('ativa', 'atrasada');
create unique index ux_assinatura_checkout on assinatura (abacatepay_checkout_id) where abacatepay_checkout_id is not null;
create unique index ux_assinatura_subs on assinatura (abacatepay_assinatura_id) where abacatepay_assinatura_id is not null;

create table cobranca (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references empresa(id) on delete cascade,
  assinatura_id   uuid not null references assinatura(id) on delete cascade,
  cliente_id      uuid references cliente(id) on delete set null,
  valor_centavos  integer not null check (valor_centavos >= 0),
  status          text not null default 'pendente' check (status in ('pendente', 'paga', 'vencida', 'cancelada', 'reembolsada')),
  metodo          text check (metodo is null or metodo in ('pix', 'cartao', 'boleto')),
  abacatepay_id   text not null unique check (char_length(abacatepay_id) between 3 and 120),
  url_pagamento   text check (url_pagamento is null or char_length(url_pagamento) <= 500),
  pix_qr_code     text,
  pix_copia_cola  text,
  vence_em        timestamptz,
  paga_em         timestamptz,
  criado_em       timestamptz not null default now()
);
comment on table cobranca is 'Um pagamento (ou tentativa) de uma assinatura. abacatepay_id único = idempotência do webhook repetido.';
create index ix_cobranca_empresa_paga on cobranca (empresa_id, paga_em desc);
create index ix_cobranca_assinatura on cobranca (assinatura_id, criado_em desc);

create table abacatepay_evento (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid references empresa(id) on delete cascade,   -- preenchido quando o evento casa com uma assinatura
  id_externo    text not null unique check (char_length(id_externo) between 3 and 120),   -- id do evento (log_…) ou corpo:<sha256>
  tipo          text not null check (char_length(tipo) between 3 and 80),
  corpo         jsonb not null,
  hash_corpo    text not null check (hash_corpo ~ '^[0-9a-f]{64}$'),
  dev_mode      boolean not null default false,
  status        text not null default 'recebido' check (status in ('recebido', 'processado', 'ignorado', 'erro')),
  erro          text check (erro is null or char_length(erro) <= 500),
  recebido_em   timestamptz not null default now(),
  processado_em timestamptz
);
comment on table abacatepay_evento is 'Webhook da AbacatePay como chegou. id_externo único: o mesmo evento reenviado não é aplicado duas vezes.';
create index ix_abacatepay_evento_recebido on abacatepay_evento (recebido_em desc);
create index ix_abacatepay_evento_status on abacatepay_evento (status) where status in ('recebido', 'erro');

create trigger trg_plano_atualizado      before update on plano      for each row execute function fn_tocar_atualizado_em();
create trigger trg_cliente_atualizado    before update on cliente    for each row execute function fn_tocar_atualizado_em();
create trigger trg_assinatura_atualizado before update on assinatura for each row execute function fn_tocar_atualizado_em();

-- =============================================================================
-- Views (security_invoker: a RLS de assinatura/plano/cobranca vale para quem consulta)
-- =============================================================================
create view v_mrr with (security_invoker = true) as
select a.empresa_id,
       (count(*) filter (where a.status = 'ativa'))::integer    as assinantes_ativos,
       (count(*) filter (where a.status = 'atrasada'))::integer as assinantes_atrasados,
       (count(*) filter (where a.status = 'pendente'))::integer as assinantes_pendentes,
       coalesce(sum(case when a.status = 'ativa'
                         then case when p.periodicidade = 'anual' then round(p.preco_centavos / 12.0) else p.preco_centavos end
                    end), 0)::bigint                          as mrr_centavos
  from assinatura a
  join plano p on p.id = a.plano_id
 group by a.empresa_id;
comment on view v_mrr is 'Receita recorrente mensal: soma das assinaturas ativas (mensal × 1, anual ÷ 12), em centavos, por empresa.';

create view v_receita_mensal with (security_invoker = true) as
select c.empresa_id,
       date_trunc('month', c.paga_em) as mes,
       sum(c.valor_centavos)::bigint   as total_centavos,
       count(*)::integer               as cobrancas
  from cobranca c
 where c.status = 'paga' and c.paga_em is not null
 group by c.empresa_id, date_trunc('month', c.paga_em);
comment on view v_receita_mensal is 'Cobranças pagas somadas por mês (paga_em), em centavos, por empresa.';

-- =============================================================================
-- Funções de apoio (prefixo fn_assinaturas_ para não colidir com as da 0001/0005)
-- =============================================================================
create or replace function fn_assinaturas_exigir_servico() returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if coalesce(auth.role(), current_user::text) <> 'service_role' then
    raise exception 'somente a chave secreta' using errcode = '42501';
  end if;
end $$;

-- Quanto dura um ciclo: a frequência da AbacatePay (WEEKLY…ANNUALLY) ou, sem ela, a periodicidade do plano
create or replace function fn_assinaturas_intervalo(p_frequencia text, p_periodicidade text) returns interval
language sql immutable as $$
  select case upper(coalesce(p_frequencia, ''))
           when 'WEEKLY'       then interval '1 week'
           when 'MONTHLY'      then interval '1 month'
           when 'QUARTERLY'    then interval '3 months'
           when 'SEMIANNUALLY' then interval '6 months'
           when 'ANNUALLY'     then interval '1 year'
           else case when p_periodicidade = 'anual' then interval '1 year' else interval '1 month' end
         end
$$;

create or replace function fn_assinaturas_metodo(p_metodo text) returns text
language sql immutable as $$
  select case upper(coalesce(p_metodo, ''))
           when 'PIX' then 'pix' when 'CARD' then 'cartao' when 'BOLETO' then 'boleto' else null
         end
$$;

-- Inteiro a partir de um texto do JSON ("9700", "9700.0"); nulo se não der
create or replace function fn_assinaturas_int(p_texto text) returns integer
language plpgsql immutable as $$
begin
  return round(p_texto::numeric)::integer;
exception when others then
  return null;
end $$;

create or replace function fn_assinaturas_timestamp(p_texto text) returns timestamptz
language plpgsql immutable as $$
begin
  return p_texto::timestamptz;
exception when others then
  return null;
end $$;

-- =============================================================================
-- RPCs da chave secreta
-- =============================================================================

-- Webhook: grava o evento cru uma vez só. Repetido → { inserido: false } com o status atual.
create or replace function registrar_evento_abacatepay(
  p_id_externo text, p_tipo text, p_corpo jsonb, p_hash text,
  p_dev_mode boolean default false, p_status text default 'recebido', p_empresa_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_id     uuid;
  v_status text;
begin
  perform fn_assinaturas_exigir_servico();
  if p_id_externo is null or char_length(p_id_externo) < 3 then
    raise exception 'id do evento vazio' using errcode = '22023';
  end if;
  if coalesce(p_status, 'recebido') not in ('recebido', 'ignorado') then
    raise exception 'status inicial inválido: %', p_status using errcode = '22023';
  end if;

  insert into abacatepay_evento (empresa_id, id_externo, tipo, corpo, hash_corpo, dev_mode, status, erro, processado_em)
  values (p_empresa_id, p_id_externo, left(coalesce(p_tipo, 'desconhecido'), 80), coalesce(p_corpo, '{}'::jsonb), p_hash,
          coalesce(p_dev_mode, false), coalesce(p_status, 'recebido'),
          case when p_status = 'ignorado' then 'ignorado na chegada' end,
          case when p_status = 'ignorado' then now() end)
  on conflict (id_externo) do nothing
  returning id into v_id;

  if v_id is not null then
    return jsonb_build_object('inserido', true, 'id', v_id, 'status', coalesce(p_status, 'recebido'));
  end if;
  select id, status into v_id, v_status from abacatepay_evento where id_externo = p_id_externo;
  return jsonb_build_object('inserido', false, 'id', v_id, 'status', v_status);
end $$;
comment on function registrar_evento_abacatepay(text, text, jsonb, text, boolean, text, uuid) is 'RPC da chave secreta: insere o webhook (on conflict do nothing) e diz se era novo.';

-- Uma cobrança por pagamento. O mesmo abacatepay_id de novo não cria outra linha
-- (só avança pendente → paga e preenche o que faltava).
create or replace function registrar_pagamento(
  p_abacatepay_id text, p_assinatura_id uuid, p_valor_centavos integer,
  p_metodo text default null, p_status text default 'paga', p_paga_em timestamptz default now(),
  p_url_pagamento text default null, p_vence_em timestamptz default null,
  p_pix_qr_code text default null, p_pix_copia_cola text default null
) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_assinatura assinatura%rowtype;
  v_id         uuid;
  v_inserido   boolean;
  v_status     text := coalesce(p_status, 'paga');
begin
  perform fn_assinaturas_exigir_servico();
  if p_abacatepay_id is null or char_length(p_abacatepay_id) < 3 then
    raise exception 'abacatepay_id vazio' using errcode = '22023';
  end if;
  select * into v_assinatura from assinatura where id = p_assinatura_id;
  if not found then
    raise exception 'assinatura % não encontrada', p_assinatura_id using errcode = 'P0002';
  end if;

  insert into cobranca (empresa_id, assinatura_id, cliente_id, valor_centavos, status, metodo, abacatepay_id,
                        url_pagamento, pix_qr_code, pix_copia_cola, vence_em, paga_em)
  values (v_assinatura.empresa_id, v_assinatura.id, v_assinatura.cliente_id, greatest(coalesce(p_valor_centavos, 0), 0),
          v_status, p_metodo, p_abacatepay_id, p_url_pagamento, p_pix_qr_code, p_pix_copia_cola, p_vence_em,
          case when v_status = 'paga' then coalesce(p_paga_em, now()) end)
  on conflict (abacatepay_id) do update
     set status  = case when cobranca.status = 'pendente' then excluded.status else cobranca.status end,
         paga_em = coalesce(cobranca.paga_em, excluded.paga_em),
         metodo  = coalesce(cobranca.metodo, excluded.metodo),
         url_pagamento  = coalesce(cobranca.url_pagamento, excluded.url_pagamento),
         pix_qr_code    = coalesce(cobranca.pix_qr_code, excluded.pix_qr_code),
         pix_copia_cola = coalesce(cobranca.pix_copia_cola, excluded.pix_copia_cola)
  returning id, (xmax = 0) into v_id, v_inserido;

  return jsonb_build_object('inserido', v_inserido, 'id', v_id);
end $$;
comment on function registrar_pagamento(text, uuid, integer, text, text, timestamptz, text, timestamptz, text, text) is 'RPC da chave secreta: cobrança idempotente por abacatepay_id.';

-- Liga (ou renova) a assinatura: ativa, subs_…, início e próxima cobrança = referência + ciclo
create or replace function ativar_assinatura(
  p_assinatura_id uuid, p_abacatepay_assinatura_id text default null, p_frequencia text default null, p_referencia timestamptz default now()
) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform fn_assinaturas_exigir_servico();
  update assinatura a
     set status                   = 'ativa',
         abacatepay_assinatura_id = coalesce(p_abacatepay_assinatura_id, a.abacatepay_assinatura_id),
         inicio_em                = coalesce(a.inicio_em, p_referencia),
         proxima_cobranca_em      = p_referencia + fn_assinaturas_intervalo(p_frequencia, p.periodicidade),
         cancel_policy            = null,
         cancelada_em             = null
    from plano p
   where p.id = a.plano_id and a.id = p_assinatura_id;
  if not found then
    raise exception 'assinatura % não encontrada', p_assinatura_id using errcode = 'P0002';
  end if;
end $$;

-- NOW corta já; NEXT_CYCLE marca e mantém o acesso até proxima_cobranca_em (conciliar_assinaturas encerra depois)
create or replace function cancelar_assinatura(p_assinatura_id uuid, p_policy text default 'NOW', p_motivo text default null) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_policy text := upper(coalesce(p_policy, 'NOW'));
  v_atual  assinatura%rowtype;
begin
  perform fn_assinaturas_exigir_servico();
  select * into v_atual from assinatura where id = p_assinatura_id;
  if not found then
    raise exception 'assinatura % não encontrada', p_assinatura_id using errcode = 'P0002';
  end if;
  if v_atual.status in ('cancelada', 'encerrada') then
    return;
  end if;
  if v_policy = 'NEXT_CYCLE' and v_atual.status in ('ativa', 'atrasada') and v_atual.proxima_cobranca_em is not null and v_atual.proxima_cobranca_em > now() then
    update assinatura set cancel_policy = 'NEXT_CYCLE', cancelada_em = coalesce(cancelada_em, now()) where id = p_assinatura_id;
  else
    update assinatura set status = 'cancelada', cancel_policy = 'NOW', cancelada_em = coalesce(cancelada_em, now()) where id = p_assinatura_id;
  end if;
end $$;

-- Aplica um evento gravado: só subscription.*; o resto fica como ignorado. Nunca lança: erro vai para a linha.
create or replace function aplicar_evento_assinatura(p_id_externo text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  e            abacatepay_evento%rowtype;
  d            jsonb;
  v_tipo       text;
  v_assinatura assinatura%rowtype;
  v_subs       text;
  v_bill       text;
  v_ext        text;
  v_policy     text;
  v_pag        jsonb;
  v_pag_id     text;
  v_valor      integer;
  v_metodo     text;
  v_freq       text;
  v_trial_fim  timestamptz;
  v_situacao   text;
  v_detalhe    text;
begin
  perform fn_assinaturas_exigir_servico();
  select * into e from abacatepay_evento where id_externo = p_id_externo for update;
  if not found then
    return jsonb_build_object('situacao', 'erro', 'detalhe', 'evento não encontrado');
  end if;
  if e.status = 'processado' then
    return jsonb_build_object('situacao', 'duplicado', 'detalhe', 'evento já processado', 'empresa_id', e.empresa_id);
  end if;
  if e.status = 'ignorado' then
    return jsonb_build_object('situacao', 'ignorado', 'detalhe', coalesce(e.erro, 'ignorado'), 'empresa_id', e.empresa_id);
  end if;

  d      := coalesce(e.corpo -> 'data', '{}'::jsonb);
  v_tipo := coalesce(e.corpo ->> 'event', e.tipo);

  if v_tipo is null or v_tipo not like 'subscription.%' then
    v_detalhe := case
      when v_tipo = 'checkout.completed' and upper(coalesce(d #>> '{checkout,frequency}', '')) = 'SUBSCRIPTION'
        then 'pagamento de assinatura chega por subscription.completed/renewed'
      else 'evento fora do módulo Assinaturas: ' || coalesce(v_tipo, '?')
    end;
    update abacatepay_evento set status = 'ignorado', erro = left(v_detalhe, 500), processado_em = now() where id = e.id;
    return jsonb_build_object('situacao', 'ignorado', 'detalhe', v_detalhe);
  end if;

  v_subs := d #>> '{subscription,id}';
  v_bill := coalesce(d #>> '{checkout,id}', d #>> '{subscription,checkoutId}');
  v_ext  := coalesce(d #>> '{checkout,externalId}', d #>> '{subscription,externalId}');

  -- Casar: o nosso id (externalId) → subs_… → bill_…
  if v_ext ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select * into v_assinatura from assinatura where id = v_ext::uuid;
  end if;
  if v_assinatura.id is null and v_subs is not null then
    select * into v_assinatura from assinatura where abacatepay_assinatura_id = v_subs;
  end if;
  if v_assinatura.id is null and v_bill is not null then
    select * into v_assinatura from assinatura where abacatepay_checkout_id = v_bill;
  end if;
  if v_assinatura.id is null then
    v_detalhe := format('assinatura não encontrada (externalId=%s, checkout=%s, subs=%s)', coalesce(v_ext, '-'), coalesce(v_bill, '-'), coalesce(v_subs, '-'));
    update abacatepay_evento set status = 'erro', erro = left(v_detalhe, 500), processado_em = now() where id = e.id;
    return jsonb_build_object('situacao', 'erro', 'detalhe', v_detalhe);
  end if;

  v_freq   := d #>> '{subscription,frequency}';
  v_pag    := case when jsonb_typeof(d -> 'payment') = 'object' then d -> 'payment' else '{}'::jsonb end;
  v_pag_id := coalesce(v_pag ->> 'id', 'evt:' || e.id_externo);
  -- paidAmount vem 0 numa tentativa que falhou: o valor da cobrança é o amount
  v_valor  := coalesce(nullif(fn_assinaturas_int(v_pag ->> 'paidAmount'), 0), fn_assinaturas_int(v_pag ->> 'amount'),
                       fn_assinaturas_int(d #>> '{subscription,amount}'), nullif(fn_assinaturas_int(d #>> '{checkout,paidAmount}'), 0),
                       fn_assinaturas_int(d #>> '{checkout,amount}'), 0);
  v_metodo := fn_assinaturas_metodo(coalesce(d #>> '{payerInformation,method}', d #>> '{subscription,method}'));

  case v_tipo
    when 'subscription.completed', 'subscription.renewed' then
      perform ativar_assinatura(v_assinatura.id, v_subs, v_freq, coalesce(e.recebido_em, now()));
      perform registrar_pagamento(v_pag_id, v_assinatura.id, v_valor, v_metodo, 'paga', coalesce(e.recebido_em, now()), v_pag ->> 'receiptUrl');
      v_situacao := 'processado';
      v_detalhe  := case when v_tipo = 'subscription.renewed' then 'assinatura renovada' else 'assinatura ativa' end;

    when 'subscription.trial_started' then
      perform ativar_assinatura(v_assinatura.id, v_subs, v_freq, coalesce(e.recebido_em, now()));
      v_trial_fim := fn_assinaturas_timestamp(d #>> '{subscription,trialEndsAt}');
      if v_trial_fim is not null then
        update assinatura set proxima_cobranca_em = v_trial_fim where id = v_assinatura.id;
      end if;
      v_situacao := 'processado';
      v_detalhe  := 'período de teste iniciado';

    when 'subscription.payment_failed' then
      update assinatura set status = 'atrasada' where id = v_assinatura.id and status in ('ativa', 'atrasada');
      if v_pag ->> 'id' is not null then
        perform registrar_pagamento(v_pag ->> 'id', v_assinatura.id, v_valor, v_metodo, 'vencida', null);
      end if;
      v_situacao := 'processado';
      v_detalhe  := 'pagamento falhou' || case when v_assinatura.status = 'pendente' then ' (1ª cobrança; segue pendente)' else ': assinatura atrasada' end;

    when 'subscription.cancelled' then
      v_policy := upper(coalesce(d #>> '{subscription,cancelPolicy}', 'NOW'));
      perform cancelar_assinatura(v_assinatura.id, v_policy, d #>> '{subscription,cancelledDueTo}');
      v_situacao := 'processado';
      v_detalhe  := case when v_policy = 'NEXT_CYCLE' then 'cancelada no fim do ciclo: acesso mantido até a próxima cobrança' else 'assinatura cancelada' end
                    || coalesce(' (' || (d #>> '{subscription,cancelledDueTo}') || ')', '');

    else
      -- plan_changed e o que mais vier: fica registrado, sem mexer na assinatura
      v_detalhe := 'evento não aplicado automaticamente: ' || v_tipo;
      update abacatepay_evento set status = 'ignorado', erro = left(v_detalhe, 500), processado_em = now(),
                                  empresa_id = coalesce(empresa_id, v_assinatura.empresa_id)
       where id = e.id;
      return jsonb_build_object('situacao', 'ignorado', 'detalhe', v_detalhe, 'assinatura_id', v_assinatura.id, 'empresa_id', v_assinatura.empresa_id);
  end case;

  update abacatepay_evento
     set status = 'processado', erro = null, processado_em = now(), empresa_id = coalesce(empresa_id, v_assinatura.empresa_id)
   where id = e.id;
  return jsonb_build_object('situacao', v_situacao, 'detalhe', v_detalhe, 'tipo', v_tipo,
                            'assinatura_id', v_assinatura.id, 'empresa_id', v_assinatura.empresa_id);
exception when others then
  -- o bloco acima foi desfeito; fica só o registro do erro na linha do evento
  update abacatepay_evento set status = 'erro', erro = left(sqlerrm, 500), processado_em = now() where id_externo = p_id_externo;
  return jsonb_build_object('situacao', 'erro', 'detalhe', left(sqlerrm, 500));
end $$;
comment on function aplicar_evento_assinatura(text) is 'RPC da chave secreta: aplica subscription.* na assinatura/cobrança; outros eventos ficam ignorados. Repetir um processado → duplicado.';

-- Tarefa horária: atrasa quem passou da próxima cobrança + carência e encerra os NEXT_CYCLE vencidos
create or replace function conciliar_assinaturas(p_carencia_dias integer default 3) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_encerradas integer;
  v_atrasadas  integer;
begin
  perform fn_assinaturas_exigir_servico();
  update assinatura
     set status = 'encerrada'
   where cancel_policy = 'NEXT_CYCLE' and status in ('ativa', 'atrasada')
     and proxima_cobranca_em is not null and proxima_cobranca_em <= now();
  get diagnostics v_encerradas = row_count;

  update assinatura
     set status = 'atrasada'
   where status = 'ativa' and cancel_policy is null
     and proxima_cobranca_em is not null
     and proxima_cobranca_em + make_interval(days => greatest(coalesce(p_carencia_dias, 0), 0)) < now();
  get diagnostics v_atrasadas = row_count;

  return jsonb_build_object('atrasadas', v_atrasadas, 'encerradas', v_encerradas);
end $$;

-- =============================================================================
-- Grants e RLS
-- =============================================================================
alter table plano             enable row level security;
alter table cliente           enable row level security;
alter table assinatura        enable row level security;
alter table cobranca          enable row level security;
alter table abacatepay_evento enable row level security;

revoke all on plano, cliente, assinatura, cobranca, abacatepay_evento, v_mrr, v_receita_mensal from anon, authenticated;
grant select, insert, update on plano   to authenticated;    -- RLS: leitura da empresa; escrita só admin
grant select, insert, update on cliente to authenticated;
grant select on assinatura to authenticated;
grant insert (empresa_id, cliente_id, plano_id) on assinatura to authenticated;   -- status e campos da AbacatePay: só a chave secreta
grant select on cobranca, abacatepay_evento, v_mrr, v_receita_mensal to authenticated;

create policy plano_ler     on plano for select to authenticated using (empresa_id = fn_empresa_atual());
create policy plano_inserir on plano for insert to authenticated with check (empresa_id = fn_empresa_atual() and fn_eh_admin());
create policy plano_editar  on plano for update to authenticated using (empresa_id = fn_empresa_atual() and fn_eh_admin()) with check (empresa_id = fn_empresa_atual() and fn_eh_admin());
create policy cliente_empresa on cliente for all to authenticated using (empresa_id = fn_empresa_atual()) with check (empresa_id = fn_empresa_atual());
create policy assinatura_ler     on assinatura for select to authenticated using (empresa_id = fn_empresa_atual());
create policy assinatura_inserir on assinatura for insert to authenticated with check (empresa_id = fn_empresa_atual());
create policy cobranca_ler on cobranca for select to authenticated using (empresa_id = fn_empresa_atual());
create policy abacatepay_evento_ler on abacatepay_evento for select to authenticated using (empresa_id = fn_empresa_atual());

revoke execute on function fn_assinaturas_exigir_servico()                       from public, anon, authenticated;
revoke execute on function fn_assinaturas_intervalo(text, text)                  from public, anon, authenticated;
revoke execute on function fn_assinaturas_metodo(text)                           from public, anon, authenticated;
revoke execute on function fn_assinaturas_int(text)                              from public, anon, authenticated;
revoke execute on function fn_assinaturas_timestamp(text)                        from public, anon, authenticated;
revoke execute on function registrar_evento_abacatepay(text, text, jsonb, text, boolean, text, uuid)                       from public, anon, authenticated;
revoke execute on function registrar_pagamento(text, uuid, integer, text, text, timestamptz, text, timestamptz, text, text) from public, anon, authenticated;
revoke execute on function ativar_assinatura(uuid, text, text, timestamptz)      from public, anon, authenticated;
revoke execute on function cancelar_assinatura(uuid, text, text)                 from public, anon, authenticated;
revoke execute on function aplicar_evento_assinatura(text)                       from public, anon, authenticated;
revoke execute on function conciliar_assinaturas(integer)                        from public, anon, authenticated;
grant  execute on function registrar_evento_abacatepay(text, text, jsonb, text, boolean, text, uuid)                       to service_role;
grant  execute on function registrar_pagamento(text, uuid, integer, text, text, timestamptz, text, timestamptz, text, text) to service_role;
grant  execute on function ativar_assinatura(uuid, text, text, timestamptz)      to service_role;
grant  execute on function cancelar_assinatura(uuid, text, text)                 to service_role;
grant  execute on function aplicar_evento_assinatura(text)                       to service_role;
grant  execute on function conciliar_assinaturas(integer)                        to service_role;
