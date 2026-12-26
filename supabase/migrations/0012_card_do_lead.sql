-- =============================================================================
-- 0012_card_do_lead.sql · o card do lead no padrão do Venttur (10/12/2026)
-- A foto e o nome do WhatsApp no lead (POST /chat/details da UAZAPI), a IA desligada só naquele
-- contato, as respostas rápidas da caixa de mensagem (por empresa; todo mundo usa, quem configura o
-- WhatsApp edita) e os eventos do card ("Lead assumido por…") na conversa sem virar a última mensagem.
-- =============================================================================

-- 1. o lead: a foto do WhatsApp e a IA desligada só aqui
alter table lead add column if not exists foto_url text check (foto_url is null or (foto_url ~ '^https://' and char_length(foto_url) <= 2000));
alter table lead add column if not exists foto_buscada_em timestamptz;
alter table lead add column if not exists ia_desligada boolean not null default false;
comment on column lead.foto_url is 'A foto do perfil do WhatsApp (imagePreview do /chat/details da UAZAPI); a busca é de novo depois de 7 dias.';
comment on column lead.ia_desligada is 'A IA não responde este contato (a chave do card); a pausa de 12 h (ia_pausada_ate) é outra coisa.';

-- 2. as respostas rápidas (até 12 por empresa, até 40 letras; sem nenhuma, a tela usa as padrão)
create table if not exists resposta_rapida (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default fn_empresa_atual() references empresa(id) on delete cascade,
  texto       text not null check (char_length(btrim(texto)) between 1 and 40),
  posicao     integer not null default 0 check (posicao between 0 and 11),
  criado_em   timestamptz not null default now()
);
create index if not exists ix_resposta_rapida on resposta_rapida (empresa_id, posicao);
comment on table resposta_rapida is 'Os chips da caixa de mensagem do card (0012). Sem linha, a tela mostra Olá!, Sim, Não, Obrigado(a), Vou verificar.';

create or replace function fn_limite_de_respostas_rapidas() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if (select count(*) from resposta_rapida where empresa_id = new.empresa_id) >= 12 then
    raise exception 'no máximo 12 respostas rápidas' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists trg_limite_de_respostas_rapidas on resposta_rapida;
create trigger trg_limite_de_respostas_rapidas before insert on resposta_rapida
  for each row execute function fn_limite_de_respostas_rapidas();

alter table resposta_rapida enable row level security;
drop policy if exists resposta_rapida_ler on resposta_rapida;
create policy resposta_rapida_ler on resposta_rapida for select to authenticated
  using (empresa_id = fn_empresa_atual());
drop policy if exists resposta_rapida_editar on resposta_rapida;
create policy resposta_rapida_editar on resposta_rapida for all to authenticated
  using (empresa_id = fn_empresa_atual() and fn_pode('crm.whatsapp.configurar'))
  with check (empresa_id = fn_empresa_atual() and fn_pode('crm.whatsapp.configurar'));
revoke all on resposta_rapida from anon, authenticated;
grant select, insert, update, delete on resposta_rapida to authenticated;

-- 3. o evento do card (autor 'sistema') fica na conversa, mas não vira a última mensagem nem conta
--    como não lida; o resto é igual à 0010
create or replace function fn_mensagem_no_lead() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rotulo text;
begin
  if new.autor = 'sistema' then
    return new;
  end if;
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
