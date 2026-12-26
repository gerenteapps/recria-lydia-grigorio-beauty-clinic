-- =============================================================================
-- 0010_whatsapp.sql · Recr.ia · o WhatsApp do CRM pela UAZAPI (09/12/2026)
-- A conversa com o lead (mensagens de entrada e saída, mídia no Storage), o lembrete da consulta ao
-- paciente (confirmação, 24 h e 2 h antes) e a fila da IA que responde sozinha. Porte enxuto do
-- WhatsApp do Venttur (academy-system) para o template: o servidor é a Vercel, então os robôs viram
-- a rota /api/tarefas/whatsapp chamada pelo pg_cron (job recria-whatsapp, a cada minuto, só com
-- trabalho). O número é uma instância da UAZAPI do criador (UAZAPI_URL + UAZAPI_INSTANCIA_TOKEN).
-- Em PGlite (testes) não há Storage, Realtime nem pg_cron: esses blocos se protegem sozinhos.
-- =============================================================================

-- ─── 1. a chave do telefone (55 + DDD + número; celular sempre com o 9) ──────────────────────
-- A mesma regra do phone.js do Venttur: tronco "0" sai, celular de 8 dígitos ganha o 9, fixo fica.
create or replace function fn_chave_br(p_digitos text) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  d text := p_digitos;
  num text;
begin
  if d is null then
    return null;
  end if;
  if length(d) = 13 and left(d, 2) = '55' and substr(d, 5, 1) = '0' then
    return fn_chave_br(left(d, 4) || substr(d, 6));
  end if;
  if length(d) = 13 and left(d, 2) = '55' then
    return d;
  end if;
  if length(d) = 12 and left(d, 2) = '55' then
    num := substr(d, 5);
    if num ~ '^[2-5]' then
      return d;
    end if;
    return '55' || substr(d, 3, 2) || '9' || num;
  end if;
  if length(d) = 11 then
    if substr(d, 3, 1) = '9' then
      return '55' || d;
    end if;
    if substr(d, 3, 1) = '0' then
      return fn_chave_br(left(d, 2) || substr(d, 4));
    end if;
    return d;
  end if;
  if length(d) = 10 then
    num := substr(d, 3);
    if num ~ '^[7-9]' then
      return '55' || left(d, 2) || '9' || num;
    end if;
    return '55' || d;
  end if;
  return null;
end $$;
comment on function fn_chave_br(text) is 'Dígitos de um telefone (10 a 14) → 55 + DDD + número com o 9 no celular; formato estranho → null.';

create or replace function fn_chave_do_telefone(p_telefone text) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  s text;
  d text;
begin
  if p_telefone is null then
    return null;
  end if;
  s := lower(btrim(p_telefone));
  if s ~ '@g\.us' or s ~ '@broadcast' or s ~ '@newsletter' then
    return null;  -- grupo, lista ou canal nunca é uma pessoa
  end if;
  s := split_part(split_part(s, '@', 1), ':', 1);
  d := regexp_replace(regexp_replace(s, '\D', '', 'g'), '^0+', '');
  if length(d) < 10 or length(d) > 14 then
    return null;
  end if;
  return coalesce(fn_chave_br(d), d);
end $$;
comment on function fn_chave_do_telefone(text) is 'Telefone, JID ("5511…@s.whatsapp.net", "…:12@…") ou número digitado → a chave de busca do lead (dígitos, celular BR com o 9). Grupo → null.';

-- ─── 2. o lead ganha as colunas da conversa ──────────────────────────────────────────────────
alter table lead add column telefone_chave text;
alter table lead add column nao_lidas integer not null default 0 check (nao_lidas >= 0);
alter table lead add column ultima_mensagem_em timestamptz;
alter table lead add column ultima_mensagem_texto text check (ultima_mensagem_texto is null or char_length(ultima_mensagem_texto) <= 200);
alter table lead add column ia_pausada_ate timestamptz;
alter table lead add column whatsapp_optout boolean not null default false;
comment on column lead.telefone_chave is 'fn_chave_do_telefone(telefone): a busca do lead pelo número do WhatsApp (gatilho).';
comment on column lead.ia_pausada_ate is 'A IA não responde este lead até aqui (um humano respondeu, ou alguém pausou).';
comment on column lead.whatsapp_optout is 'O lead pediu para não receber mensagens automáticas (lembretes e automações).';

update lead set telefone_chave = fn_chave_do_telefone(telefone) where telefone is not null;
-- sem índice único: o CRM aceita dois leads com o mesmo telefone; a busca pega o mais recente e a
-- criação pelo WhatsApp é serializada por número (pg_advisory_xact_lock em whatsapp_registrar)
create index ix_lead_telefone_chave on lead (empresa_id, telefone_chave) where telefone_chave is not null;
create index ix_lead_conversa on lead (empresa_id, ultima_mensagem_em desc) where ultima_mensagem_em is not null;

create or replace function fn_lead_chave_do_telefone() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' or new.telefone is distinct from old.telefone then
    new.telefone_chave := fn_chave_do_telefone(new.telefone);
  end if;
  return new;
end $$;
create trigger trg_lead_chave_do_telefone before insert or update of telefone on lead
  for each row execute function fn_lead_chave_do_telefone();

-- ─── 3. as mensagens ─────────────────────────────────────────────────────────────────────────
create table mensagem (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null references empresa(id) on delete cascade,
  lead_id          uuid not null references lead(id) on delete cascade,
  direcao          text not null check (direcao in ('entrada', 'saida')),
  autor            text not null check (autor in ('lead', 'usuario', 'ia', 'automacao', 'sistema', 'celular')),
  autor_id         uuid references usuario(id) on delete set null,
  tipo             text not null default 'texto' check (tipo in ('texto', 'audio', 'imagem', 'video', 'documento', 'figurinha', 'outro')),
  texto            text check (texto is null or char_length(texto) <= 8000),
  midia_caminho    text check (midia_caminho is null or char_length(midia_caminho) <= 300),
  midia_mime       text check (midia_mime is null or char_length(midia_mime) <= 120),
  midia_nome       text check (midia_nome is null or char_length(midia_nome) <= 200),
  midia_status     text not null default 'nenhuma' check (midia_status in ('nenhuma', 'pendente', 'pronta', 'falhou')),
  midia_tentativas integer not null default 0,
  id_externo       text check (id_externo is null or char_length(id_externo) <= 200),
  status           text not null check (status in ('recebida', 'enviando', 'enviada', 'entregue', 'lida', 'erro')),
  erro             text check (erro is null or char_length(erro) <= 500),
  enviada_em       timestamptz,
  criado_em        timestamptz not null default now(),
  constraint mensagem_tem_conteudo check (texto is not null or tipo <> 'texto'),
  constraint mensagem_autor_da_direcao check ((direcao = 'entrada') = (autor = 'lead'))
);
comment on table mensagem is 'Conversa do lead no WhatsApp. Entrada pelo webhook (/api/webhooks/whatsapp); saída pela tela, pela IA, pelos lembretes e pelas automações.';
comment on column mensagem.autor is 'lead (entrada) · usuario (tela) · ia · automacao (lembretes e automações) · sistema · celular (enviada pelo celular do número).';
create unique index ux_mensagem_id_externo on mensagem (empresa_id, id_externo) where id_externo is not null;
create index ix_mensagem_lead on mensagem (lead_id, criado_em desc);
create index ix_mensagem_midia_pendente on mensagem (criado_em) where midia_status = 'pendente';

-- a última mensagem vai para o lead (a caixa de conversas ordena por ela); a resposta de uma pessoa
-- pausa a IA naquele lead por 12 h (o humano assumiu a conversa)
create or replace function fn_mensagem_no_lead() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rotulo text;
begin
  v_rotulo := coalesce(nullif(btrim(new.texto), ''),
                       case new.tipo when 'audio' then 'Áudio' when 'imagem' then 'Imagem' when 'video' then 'Vídeo'
                                     when 'documento' then 'Documento' when 'figurinha' then 'Figurinha' else 'Mensagem' end);
  update lead
     set ultima_mensagem_em    = greatest(coalesce(ultima_mensagem_em, '-infinity'::timestamptz), coalesce(new.enviada_em, new.criado_em)),
         ultima_mensagem_texto = left(v_rotulo, 200),
         nao_lidas             = nao_lidas + case when new.direcao = 'entrada' then 1 else 0 end,
         ia_pausada_ate        = case when new.direcao = 'saida' and new.autor in ('usuario', 'celular')
                                      then greatest(coalesce(ia_pausada_ate, now()), now() + interval '12 hours')
                                      else ia_pausada_ate end
   where id = new.lead_id;
  return new;
end $$;
create trigger trg_mensagem_no_lead after insert on mensagem
  for each row execute function fn_mensagem_no_lead();

-- ─── 4. o número (um por empresa) ────────────────────────────────────────────────────────────
create table whatsapp_canal (
  empresa_id          uuid primary key references empresa(id) on delete cascade,
  estado              text not null default 'desconectado' check (estado in ('desconectado', 'conectando', 'conectado', 'hibernado')),
  numero              text check (numero is null or char_length(numero) <= 30),
  conectado_em        timestamptz,
  desconectado_em     timestamptz,
  ultimo_evento_em    timestamptz,
  falhas_de_saude     integer not null default 0,
  saude_conferida_em  timestamptz,
  aviso_enviado_em    timestamptz,
  atualizado_em       timestamptz not null default now()
);
comment on table whatsapp_canal is 'O estado do número da empresa na UAZAPI (o token fica na variável UAZAPI_INSTANCIA_TOKEN, nunca no banco).';
create trigger trg_whatsapp_canal_atualizado before update on whatsapp_canal for each row execute function fn_tocar_atualizado_em();

-- ─── 5. os lembretes ao paciente ─────────────────────────────────────────────────────────────
create table whatsapp_lembretes (
  empresa_id           uuid primary key references empresa(id) on delete cascade,
  confirmacao_ativa    boolean not null default true,
  lembrete_24h_ativo   boolean not null default true,
  lembrete_2h_ativo    boolean not null default true,
  texto_confirmacao    text not null default 'Oi, {{nome}}! Seu horário está marcado para {{data}} às {{hora}}. Qualquer coisa, é só responder aqui.'
                       check (char_length(texto_confirmacao) between 5 and 1000),
  texto_24h            text not null default 'Oi, {{nome}}! Passando para lembrar do seu horário amanhã, {{data}} às {{hora}}. Pode confirmar por aqui?'
                       check (char_length(texto_24h) between 5 and 1000),
  texto_2h             text not null default 'Oi, {{nome}}! Seu horário é hoje às {{hora}}. Até já!'
                       check (char_length(texto_2h) between 5 and 1000),
  atualizado_em        timestamptz not null default now()
);
comment on table whatsapp_lembretes is 'Quais lembretes saem e o texto de cada um. Variáveis: {{nome}}, {{data}}, {{hora}}, {{empresa}}.';
create trigger trg_whatsapp_lembretes_atualizado before update on whatsapp_lembretes for each row execute function fn_tocar_atualizado_em();

create table lembrete_whatsapp (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references empresa(id) on delete cascade,
  compromisso_id  uuid not null references compromisso(id) on delete cascade,
  tipo            text not null check (tipo in ('confirmacao', '24h', '2h')),
  enviar_em       timestamptz not null,
  status          text not null default 'pendente' check (status in ('pendente', 'enviado', 'pulado', 'falhou')),
  tentativas      integer not null default 0,
  posse_ate       timestamptz,
  enviado_em      timestamptz,
  motivo          text check (motivo is null or char_length(motivo) <= 300),
  mensagem_id     uuid references mensagem(id) on delete set null,
  unique (compromisso_id, tipo)
);
comment on table lembrete_whatsapp is 'Um lembrete por compromisso e por tipo. O gatilho do compromisso agenda e remarca; /api/tarefas/whatsapp envia.';
create index ix_lembrete_whatsapp_pendente on lembrete_whatsapp (enviar_em) where status = 'pendente';

-- agenda (e remarca) os lembretes do compromisso: só com lead; cancelado, realizado ou falta pula
create or replace function fn_agendar_lembretes_whatsapp() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_encerrado boolean := new.status in ('cancelado', 'realizado', 'faltou') or new.lead_id is null;
begin
  if v_encerrado then
    update lembrete_whatsapp set status = 'pulado', motivo = 'compromisso sem lead ou encerrado'
     where compromisso_id = new.id and status = 'pendente';
    return new;
  end if;
  if tg_op = 'INSERT' then
    insert into lembrete_whatsapp (empresa_id, compromisso_id, tipo, enviar_em)
    values (new.empresa_id, new.id, 'confirmacao', now())
    on conflict (compromisso_id, tipo) do nothing;
  end if;
  if tg_op = 'INSERT' or new.inicio_em is distinct from old.inicio_em or new.lead_id is distinct from old.lead_id
     or (old.status in ('cancelado', 'realizado', 'faltou') and new.status not in ('cancelado', 'realizado', 'faltou')) then
    insert into lembrete_whatsapp (empresa_id, compromisso_id, tipo, enviar_em, status)
    values (new.empresa_id, new.id, '24h', new.inicio_em - interval '24 hours', case when new.inicio_em - interval '24 hours' > now() then 'pendente' else 'pulado' end),
           (new.empresa_id, new.id, '2h',  new.inicio_em - interval '2 hours',  case when new.inicio_em - interval '2 hours'  > now() then 'pendente' else 'pulado' end)
    on conflict (compromisso_id, tipo) do update
       set enviar_em = excluded.enviar_em, status = excluded.status, tentativas = 0, posse_ate = null, motivo = null;
  end if;
  return new;
end $$;
create trigger trg_compromisso_lembretes_whatsapp after insert or update of inicio_em, status, lead_id on compromisso
  for each row execute function fn_agendar_lembretes_whatsapp();

-- ─── 6. a IA que responde ────────────────────────────────────────────────────────────────────
create table ia_config (
  empresa_id           uuid primary key references empresa(id) on delete cascade,
  ativa                boolean not null default false,
  nome                 text not null default 'Assistente' check (char_length(nome) between 1 and 40),
  modelo               text not null default 'claude-sonnet-5-5' check (modelo in ('claude-sonnet-5-5', 'claude-haiku-5-5')),
  dados_da_empresa     text check (dados_da_empresa is null or char_length(dados_da_empresa) <= 8000),
  horario              text check (horario is null or char_length(horario) <= 500),
  teto_dia_usd         numeric(8, 2) not null default 5 check (teto_dia_usd > 0 and teto_dia_usd <= 200),
  teto_turno_usd       numeric(6, 2) not null default 0.5 check (teto_turno_usd > 0 and teto_turno_usd <= 5),
  circuito_aberto_ate  timestamptz,
  falhas_seguidas      integer not null default 0,
  atualizado_em        timestamptz not null default now()
);
comment on table ia_config is 'A IA que responde no WhatsApp: ligada ou não, o que ela sabe da empresa, o modelo e os tetos de custo (US$, na chave da Anthropic do criador).';
create trigger trg_ia_config_atualizado before update on ia_config for each row execute function fn_tocar_atualizado_em();

create table ia_fila (
  lead_id       uuid primary key references lead(id) on delete cascade,
  empresa_id    uuid not null references empresa(id) on delete cascade,
  primeira_em   timestamptz not null default now(),
  responder_em  timestamptz not null,
  posse_ate     timestamptz,
  tentativas    integer not null default 0
);
comment on table ia_fila is 'Conversas esperando a IA. Debounce: responde no menor entre a 1ª mensagem + 25 s e a última + 8 s (5 s nas seguintes).';
create index ix_ia_fila_vencida on ia_fila (responder_em);

create table ia_turno (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references empresa(id) on delete cascade,
  lead_id         uuid references lead(id) on delete set null,
  status          text not null default 'pensando' check (status in ('pensando', 'respondeu', 'passou_para_humano', 'pulou', 'erro')),
  modelo          text,
  tokens_entrada  integer not null default 0,
  tokens_saida    integer not null default 0,
  cache_leitura   integer not null default 0,
  cache_escrita   integer not null default 0,
  custo_usd       numeric(10, 5) not null default 0,
  ferramentas     jsonb not null default '[]'::jsonb check (jsonb_typeof(ferramentas) = 'array'),
  motivo          text check (motivo is null or char_length(motivo) <= 500),
  criado_em       timestamptz not null default now(),
  terminado_em    timestamptz
);
comment on table ia_turno is 'Cada resposta da IA: tokens, custo em US$ e o que ela fez (ferramentas). Os tetos de ia_config somam daqui.';
create index ix_ia_turno_dia on ia_turno (empresa_id, criado_em desc);

-- põe (ou empurra) a conversa na fila da IA
create or replace function ia_enfileirar(p_lead uuid) returns timestamptz
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_empresa uuid;
  v_quando  timestamptz;
begin
  select empresa_id into v_empresa from lead where id = p_lead;
  if v_empresa is null then
    return null;
  end if;
  insert into ia_fila as f (lead_id, empresa_id, primeira_em, responder_em)
  values (p_lead, v_empresa, now(), now() + interval '8 seconds')
  on conflict (lead_id) do update
     set responder_em = least(f.primeira_em + interval '25 seconds', now() + interval '5 seconds')
  returning responder_em into v_quando;
  return v_quando;
end $$;

-- pega até p_limite conversas vencidas, sem pegar a mesma duas vezes (posse de 3 min)
create or replace function ia_reivindicar(p_limite integer default 5) returns setof ia_fila
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  return query
  update ia_fila f
     set posse_ate = now() + interval '3 minutes', tentativas = f.tentativas + 1
   where f.lead_id in (select x.lead_id from ia_fila x
                        where x.responder_em <= now() and (x.posse_ate is null or x.posse_ate < now())
                        order by x.responder_em
                        limit greatest(1, least(coalesce(p_limite, 5), 20))
                        for update skip locked)
  returning f.*;
end $$;

-- fecha o turno: sai da fila se nada novo chegou durante a resposta; senão solta para outro turno
create or replace function ia_concluir(p_lead uuid, p_responder_em timestamptz) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_saiu integer;
begin
  delete from ia_fila where lead_id = p_lead and responder_em <= p_responder_em;
  get diagnostics v_saiu = row_count;
  if v_saiu = 0 then
    update ia_fila set posse_ate = null where lead_id = p_lead;
  end if;
  return v_saiu > 0;
end $$;

create or replace function ia_custo_do_dia(p_empresa uuid) returns numeric
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(sum(custo_usd), 0) from ia_turno
   where empresa_id = p_empresa and criado_em >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
$$;

-- ─── 7. a entrada do webhook numa chamada só ─────────────────────────────────────────────────
-- Acha o lead pelo telefone (o mais recente) ou cria no 1º passo do funil padrão, e grava a
-- mensagem sem repetir (id_externo). Serializa por número: duas mensagens de um número novo ao
-- mesmo tempo não criam dois leads.
create or replace function whatsapp_registrar(
  p_telefone   text,
  p_nome       text,
  p_direcao    text,
  p_tipo       text,
  p_texto      text,
  p_id_externo text,
  p_enviada_em timestamptz,
  p_tem_midia  boolean default false,
  p_midia_nome text default null
) returns table (lead_id uuid, mensagem_id uuid, lead_novo boolean, repetida boolean)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_empresa uuid;
  v_chave   text := fn_chave_do_telefone(p_telefone);
  v_lead    uuid;
  v_novo    boolean := false;
  v_etapa   uuid;
  v_msg     uuid;
begin
  if v_chave is null then
    raise exception 'telefone inválido' using errcode = '22023';
  end if;
  if p_direcao not in ('entrada', 'saida') then
    raise exception 'direção inválida' using errcode = '22023';
  end if;
  select id into v_empresa from empresa order by criado_em limit 1;
  if v_empresa is null then
    raise exception 'sem empresa' using errcode = 'P0002';
  end if;

  -- repetida (a UAZAPI manda de novo): nada muda
  if p_id_externo is not null then
    select m.id, m.lead_id into v_msg, v_lead from mensagem m where m.empresa_id = v_empresa and m.id_externo = p_id_externo;
    if v_msg is not null then
      return query select v_lead, v_msg, false, true;
      return;
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('whatsapp:' || v_chave, 0));
  select l.id into v_lead from lead l
   where l.empresa_id = v_empresa and l.telefone_chave = v_chave
   order by (l.status = 'ativo') desc, l.ultima_mensagem_em desc nulls last, l.criado_em desc
   limit 1;
  if v_lead is null then
    select e.id into v_etapa
      from funil f join etapa e on e.funil_id = f.id
     where f.empresa_id = v_empresa and f.padrao and e.tipo = 'normal'
     order by e.posicao limit 1;
    if v_etapa is null then
      select e.id into v_etapa from etapa e where e.empresa_id = v_empresa and e.tipo = 'normal' order by e.posicao limit 1;
    end if;
    if v_etapa is null then
      raise exception 'sem etapa para o lead novo' using errcode = 'P0002';
    end if;
    perform set_config('recria.ator', 'sistema', true);
    insert into lead (empresa_id, nome, telefone, etapa_id, funil_id, origem)
    values (v_empresa, left(coalesce(nullif(btrim(p_nome), ''), '+' || v_chave), 120), '+' || v_chave, v_etapa,
            (select funil_id from etapa where id = v_etapa), 'WhatsApp')
    returning id into v_lead;
    v_novo := true;
  end if;

  insert into mensagem (empresa_id, lead_id, direcao, autor, tipo, texto, id_externo, status, enviada_em, midia_status, midia_nome)
  values (v_empresa, v_lead, p_direcao, case when p_direcao = 'entrada' then 'lead' else 'celular' end,
          coalesce(nullif(p_tipo, ''), 'texto'), nullif(left(p_texto, 8000), ''), p_id_externo,
          case when p_direcao = 'entrada' then 'recebida' else 'enviada' end, p_enviada_em,
          case when p_tem_midia then 'pendente' else 'nenhuma' end, left(p_midia_nome, 200))
  on conflict (empresa_id, id_externo) where id_externo is not null do nothing
  returning id into v_msg;
  if v_msg is null then
    select m.id into v_msg from mensagem m where m.empresa_id = v_empresa and m.id_externo = p_id_externo;
    return query select v_lead, v_msg, v_novo, true;
    return;
  end if;
  return query select v_lead, v_msg, v_novo, false;
end $$;
comment on function whatsapp_registrar(text, text, text, text, text, text, timestamptz, boolean, text) is 'Webhook da UAZAPI: acha ou cria o lead pelo telefone e grava a mensagem (idempotente por id_externo). Só o servidor (chave secreta).';

-- recibo de entrega e leitura: só avança (enviada → entregue → lida), nunca volta
create or replace function whatsapp_atualizar_status(p_ids text[], p_status text) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_n integer;
begin
  if p_status not in ('entregue', 'lida') then
    return 0;
  end if;
  update mensagem
     set status = p_status
   where id_externo = any(p_ids) and direcao = 'saida'
     and (case status when 'enviando' then 1 when 'enviada' then 2 when 'entregue' then 3 when 'lida' then 4 else 0 end)
       < (case p_status when 'entregue' then 3 else 4 end)
     and status <> 'erro';
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- pega os lembretes vencidos (posse de 2 min; ninguém pega o mesmo duas vezes) com o que o envio precisa
create or replace function whatsapp_reivindicar_lembretes(p_limite integer default 20)
returns table (id uuid, tipo text, enviar_em timestamptz, tentativas integer, compromisso_id uuid, inicio_em timestamptz,
               status_do_compromisso text, lead_id uuid, lead_nome text, telefone_chave text, whatsapp_optout boolean, empresa_id uuid, empresa_nome text)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  return query
  with pegos as (
    update lembrete_whatsapp l
       set posse_ate = now() + interval '2 minutes', tentativas = l.tentativas + 1
     where l.id in (select x.id from lembrete_whatsapp x
                     where x.status = 'pendente' and x.enviar_em <= now() and (x.posse_ate is null or x.posse_ate < now())
                     order by x.enviar_em
                     limit greatest(1, least(coalesce(p_limite, 20), 50))
                     for update skip locked)
    returning l.id, l.tipo, l.enviar_em, l.tentativas, l.compromisso_id
  )
  select p.id, p.tipo, p.enviar_em, p.tentativas, c.id, c.inicio_em, c.status, ld.id, ld.nome, ld.telefone_chave, ld.whatsapp_optout, c.empresa_id, e.nome
    from pegos p
    join compromisso c on c.id = p.compromisso_id
    join empresa e on e.id = c.empresa_id
    left join lead ld on ld.id = c.lead_id;
end $$;

-- ─── 8. RLS e permissões ─────────────────────────────────────────────────────────────────────
alter table mensagem           enable row level security;
alter table whatsapp_canal     enable row level security;
alter table whatsapp_lembretes enable row level security;
alter table lembrete_whatsapp  enable row level security;
alter table ia_config          enable row level security;
alter table ia_fila            enable row level security;
alter table ia_turno           enable row level security;

create policy mensagem_ler on mensagem for select to authenticated
  using (empresa_id = fn_empresa_atual());
-- a pessoa só grava a própria mensagem de saída (a tela); o resto é do servidor
create policy mensagem_enviar on mensagem for insert to authenticated
  with check (empresa_id = fn_empresa_atual() and direcao = 'saida' and autor = 'usuario' and autor_id = (select auth.uid()) and status = 'enviando');

create policy whatsapp_canal_ler on whatsapp_canal for select to authenticated
  using (empresa_id = fn_empresa_atual());

create policy whatsapp_lembretes_ler on whatsapp_lembretes for select to authenticated
  using (empresa_id = fn_empresa_atual());
create policy whatsapp_lembretes_admin on whatsapp_lembretes for update to authenticated
  using (empresa_id = fn_empresa_atual() and fn_pode('crm.whatsapp.configurar'))
  with check (empresa_id = fn_empresa_atual() and fn_pode('crm.whatsapp.configurar'));

create policy lembrete_whatsapp_ler on lembrete_whatsapp for select to authenticated
  using (empresa_id = fn_empresa_atual());

create policy ia_config_ler on ia_config for select to authenticated
  using (empresa_id = fn_empresa_atual());
create policy ia_config_admin on ia_config for update to authenticated
  using (empresa_id = fn_empresa_atual() and fn_pode('crm.whatsapp.configurar'))
  with check (empresa_id = fn_empresa_atual() and fn_pode('crm.whatsapp.configurar'));

create policy ia_turno_admin on ia_turno for select to authenticated
  using (empresa_id = fn_empresa_atual() and fn_pode('crm.whatsapp.configurar'));

revoke all on mensagem, whatsapp_canal, whatsapp_lembretes, lembrete_whatsapp, ia_config, ia_fila, ia_turno from anon, authenticated;
grant select, insert on mensagem to authenticated;
grant select on whatsapp_canal, lembrete_whatsapp, ia_turno to authenticated;
grant select on whatsapp_lembretes, ia_config to authenticated;
grant update (confirmacao_ativa, lembrete_24h_ativo, lembrete_2h_ativo, texto_confirmacao, texto_24h, texto_2h) on whatsapp_lembretes to authenticated;
grant update (ativa, nome, modelo, dados_da_empresa, horario, teto_dia_usd, teto_turno_usd) on ia_config to authenticated;

revoke execute on function fn_chave_br(text)                 from public, anon;
revoke execute on function fn_chave_do_telefone(text)        from public, anon;
grant  execute on function fn_chave_br(text)                 to authenticated;
grant  execute on function fn_chave_do_telefone(text)        to authenticated;
revoke execute on function fn_lead_chave_do_telefone()       from public, anon, authenticated;
revoke execute on function fn_mensagem_no_lead()             from public, anon, authenticated;
revoke execute on function fn_agendar_lembretes_whatsapp()   from public, anon, authenticated;
revoke execute on function ia_enfileirar(uuid)               from public, anon, authenticated;
revoke execute on function ia_reivindicar(integer)           from public, anon, authenticated;
revoke execute on function ia_concluir(uuid, timestamptz)    from public, anon, authenticated;
revoke execute on function ia_custo_do_dia(uuid)             from public, anon, authenticated;
revoke execute on function whatsapp_registrar(text, text, text, text, text, text, timestamptz, boolean, text) from public, anon, authenticated;
revoke execute on function whatsapp_atualizar_status(text[], text) from public, anon, authenticated;
revoke execute on function whatsapp_reivindicar_lembretes(integer) from public, anon, authenticated;

-- as linhas de configuração de quem já existe (empresas novas ganham pelo gatilho abaixo)
insert into whatsapp_canal (empresa_id) select id from empresa on conflict do nothing;
insert into whatsapp_lembretes (empresa_id) select id from empresa on conflict do nothing;
insert into ia_config (empresa_id) select id from empresa on conflict do nothing;

create or replace function fn_empresa_whatsapp_padrao() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into whatsapp_canal (empresa_id) values (new.id) on conflict do nothing;
  insert into whatsapp_lembretes (empresa_id) values (new.id) on conflict do nothing;
  insert into ia_config (empresa_id) values (new.id) on conflict do nothing;
  return new;
end $$;
revoke execute on function fn_empresa_whatsapp_padrao() from public, anon, authenticated;
create trigger trg_empresa_whatsapp_padrao after insert on empresa
  for each row execute function fn_empresa_whatsapp_padrao();

-- ─── 9. Storage (mídia), Realtime (a conversa ao vivo) e o cron ─────────────────────────────
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('whatsapp', 'whatsapp', false, 52428800)
    on conflict (id) do nothing;
  end if;
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mensagem') then
      execute 'alter publication supabase_realtime add table public.mensagem';
    end if;
  end if;
end $$;

-- há trabalho para /api/tarefas/whatsapp? (lembrete vencido, conversa na fila da IA, mídia por
-- baixar, ou a conferência do número a cada 5 min)
create or replace function fn_whatsapp_tem_trabalho() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from lembrete_whatsapp l where l.status = 'pendente' and l.enviar_em <= now() and (l.posse_ate is null or l.posse_ate < now()))
      or exists (select 1 from ia_fila f where f.responder_em <= now() and (f.posse_ate is null or f.posse_ate < now()))
      or exists (select 1 from mensagem m where m.midia_status = 'pendente' and m.midia_tentativas < 5 and m.criado_em < now() - interval '1 minute')
      or exists (select 1 from whatsapp_canal c where c.estado <> 'desconectado' and (c.saude_conferida_em is null or c.saude_conferida_em < now() - interval '5 minutes'));
$$;
revoke execute on function fn_whatsapp_tem_trabalho() from public, anon, authenticated;

create or replace function fn_chamar_tarefa_whatsapp() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if fn_whatsapp_tem_trabalho() then
    perform fn_chamar_tarefa('/api/tarefas/whatsapp');
  end if;
end $$;
revoke execute on function fn_chamar_tarefa_whatsapp() from public, anon, authenticated;

do $$
begin
  if to_regnamespace('cron') is null then
    raise notice '0010_whatsapp: sem pg_cron neste banco; job recria-whatsapp não agendado';
    return;
  end if;
  perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'recria-whatsapp';
  perform cron.schedule('recria-whatsapp', '* * * * *', $j$select public.fn_chamar_tarefa_whatsapp()$j$);
end $$;
