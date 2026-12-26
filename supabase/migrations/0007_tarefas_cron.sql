-- =============================================================================
-- 0007_tarefas_cron.sql · Os jobs do template no pg_cron (sem robô Node)
--
-- Cada job chama uma rota de máquina do app com `Authorization: Bearer <TAREFAS_SEGREDO>`
-- via pg_net; o app responde 202 na hora e faz o trabalho em `after()`.
--
--   recria-automacoes   * * * * *   POST /api/tarefas/automacoes  (só se há trabalho: fn_automacoes_tem_trabalho)
--   recria-lembretes    */5 * * * * POST /api/tarefas/lembretes   (frente 9; só se há compromisso a lembrar)
--   recria-assinaturas  0 * * * *   POST /api/tarefas/assinaturas (frente 11: atrasadas e conciliação)
--   recria-limpeza      15 3 * * *  select automacao_limpeza()    (0005)
--
-- Segredos no Vault: `recria_tarefas_segredo` (= TAREFAS_SEGREDO do app) e `recria_site_url`
-- (URL pública sem barra no fim). Este arquivo traz os placeholders {{TAREFAS_SEGREDO}} e
-- {{SITE_URL}}, que o gerador (etapa supabase_migrar da publicação) substitui antes de
-- aplicar. Sem substituição (dev, PGlite), os segredos NÃO são gravados e os jobs chamam
-- nada: grave-os à mão com vault.create_secret(...) quando publicar por fora.
--
-- PGlite (testes) não tem pg_cron, pg_net nem Vault: tudo aqui é guardado por
-- to_regnamespace('cron'|'net'|'vault') e `exception when others`, e o arquivo aplica
-- sem erro (só NOTICEs). Em desenvolvimento o instrumentation.ts (AUTOMACOES_VARREDURA_MS)
-- substitui o cron das automações.
--
-- Idempotente: pode rodar de novo (refaz as funções, regrava os segredos, reagenda).
-- =============================================================================

-- ─── extensões (só onde existem) ─────────────────────────────────────────────
do $$
begin
  if to_regnamespace('cron') is null then
    begin
      execute 'create extension if not exists pg_cron';
    exception when others then
      raise notice '0007_tarefas_cron: pg_cron indisponível (%); os jobs recria-* não foram agendados', sqlerrm;
    end;
  end if;
  if to_regnamespace('net') is null then
    begin
      execute 'create extension if not exists pg_net with schema extensions';
    exception when others then
      begin
        execute 'create extension if not exists pg_net';
      exception when others then
        raise notice '0007_tarefas_cron: pg_net indisponível (%); fn_chamar_tarefa não consegue chamar o app', sqlerrm;
      end;
    end;
  end if;
end $$;

-- ─── segredos no Vault (placeholders substituídos pela publicação) ────────────
do $$
declare
  v_segredo text := '{{TAREFAS_SEGREDO}}';
  v_url     text := '{{SITE_URL}}';
  v_id      uuid;
begin
  if to_regnamespace('vault') is null then
    raise notice '0007_tarefas_cron: Vault indisponível; recria_tarefas_segredo e recria_site_url não gravados';
    return;
  end if;
  if v_segredo like '{{%' or v_url like '{{%' or length(v_segredo) < 16 then
    raise notice '0007_tarefas_cron: placeholders não substituídos; grave recria_tarefas_segredo e recria_site_url no Vault';
    return;
  end if;
  select s.id into v_id from vault.secrets s where s.name = 'recria_tarefas_segredo' limit 1;
  if v_id is null then
    perform vault.create_secret(v_segredo, 'recria_tarefas_segredo', 'Bearer das rotas POST /api/tarefas/* (= TAREFAS_SEGREDO do app)');
  else
    perform vault.update_secret(v_id, v_segredo);
  end if;
  select s.id into v_id from vault.secrets s where s.name = 'recria_site_url' limit 1;
  if v_id is null then
    perform vault.create_secret(rtrim(v_url, '/'), 'recria_site_url', 'URL pública do sistema, sem barra no fim');
  else
    perform vault.update_secret(v_id, rtrim(v_url, '/'));
  end if;
end $$;

-- ─── há trabalho para o executor das automações? (puro SQL; vale no PGlite) ──
create or replace function fn_automacoes_tem_trabalho() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from automacao_evento e where e.status = 'pendente' and e.disponivel_em <= now())
      or exists (select 1 from automacao_evento e where e.status = 'processando' and e.locked_until < now())
      or exists (select 1
                   from automacao_execucao x
                   join automacao a on a.id = x.automacao_id
                  where x.status in ('em_andamento', 'esperando')
                    and x.proximo_em <= now()
                    and (x.locked_until is null or x.locked_until < now())
                    and a.status = 'ativa' and a.excluida_em is null)
      or exists (select 1 from automacao a
                  where a.status = 'ativa' and a.excluida_em is null and a.gatilho_tipo = 'parado_na_coluna');
$$;
comment on function fn_automacoes_tem_trabalho() is 'Evento pendente vencido, execução vencida de automação ativa ou automação ativa "parado na coluna": o cron só chama o app quando é verdade.';

-- ─── chamar uma rota de máquina do app (pg_net + Vault) ───────────────────────
create or replace function fn_chamar_tarefa(p_rota text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_url     text;
  v_segredo text;
begin
  if to_regnamespace('vault') is null or to_regnamespace('net') is null then
    return;
  end if;
  select decrypted_secret into v_url     from vault.decrypted_secrets where name = 'recria_site_url'        limit 1;
  select decrypted_secret into v_segredo from vault.decrypted_secrets where name = 'recria_tarefas_segredo' limit 1;
  if v_url is null or v_segredo is null or p_rota is null or left(p_rota, 1) <> '/' then
    return;
  end if;
  perform net.http_post(
    url                  := rtrim(v_url, '/') || p_rota,
    body                 := '{}'::jsonb,
    headers              := jsonb_build_object('Authorization', 'Bearer ' || v_segredo, 'Content-Type', 'application/json'),
    timeout_milliseconds := 8000
  );
end $$;
comment on function fn_chamar_tarefa(text) is 'POST <recria_site_url><p_rota> com o Bearer do Vault. Sem Vault/pg_net ou sem segredos, não faz nada.';

create or replace function fn_chamar_tarefa_automacoes() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if fn_automacoes_tem_trabalho() then
    perform fn_chamar_tarefa('/api/tarefas/automacoes');
  end if;
end $$;
comment on function fn_chamar_tarefa_automacoes() is 'pg_cron recria-automacoes (a cada minuto): com trabalho na fila, chama POST /api/tarefas/automacoes.';

-- ─── há lembrete para mandar? (frente 9: janela de 60 min à frente, 5 min para trás) ──
-- plpgsql (o corpo só é resolvido na chamada): sem a tabela compromisso (0003) responde false.
create or replace function fn_lembretes_tem_trabalho() returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_tem boolean := false;
begin
  if to_regclass('public.compromisso') is null then
    return false;
  end if;
  execute $q$select exists (select 1 from compromisso c
                             where c.lembrete_enviado_em is null
                               and c.status in ('agendado', 'confirmado')
                               and c.inicio_em between now() - interval '5 minutes' and now() + interval '61 minutes')$q$
     into v_tem;
  return coalesce(v_tem, false);
exception when others then
  return true;  -- na dúvida, chama: a rota é idempotente
end $$;
comment on function fn_lembretes_tem_trabalho() is 'Compromisso agendado/confirmado começando em até 60 min sem lembrete: o cron só chama /api/tarefas/lembretes quando é verdade.';

create or replace function fn_chamar_tarefa_lembretes() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if fn_lembretes_tem_trabalho() then
    perform fn_chamar_tarefa('/api/tarefas/lembretes');
  end if;
end $$;
comment on function fn_chamar_tarefa_lembretes() is 'pg_cron recria-lembretes (a cada 5 min): com compromisso a lembrar, chama POST /api/tarefas/lembretes.';

revoke execute on function fn_automacoes_tem_trabalho() from public, anon, authenticated;
revoke execute on function fn_lembretes_tem_trabalho() from public, anon, authenticated;
revoke execute on function fn_chamar_tarefa_lembretes() from public, anon, authenticated;
grant execute on function fn_lembretes_tem_trabalho() to service_role;
revoke execute on function fn_chamar_tarefa(text) from public, anon, authenticated;
revoke execute on function fn_chamar_tarefa_automacoes() from public, anon, authenticated;
grant execute on function fn_automacoes_tem_trabalho() to service_role;

-- ─── jobs (só com pg_cron) ────────────────────────────────────────────────────
do $$
begin
  if to_regnamespace('cron') is null then
    raise notice '0007_tarefas_cron: sem pg_cron neste banco; jobs recria-automacoes, recria-lembretes, recria-assinaturas e recria-limpeza não agendados';
    return;
  end if;
  perform cron.unschedule(j.jobid)
     from cron.job j
    where j.jobname in ('recria-automacoes', 'recria-lembretes', 'recria-assinaturas', 'recria-limpeza');
  perform cron.schedule('recria-automacoes',  '* * * * *',   $j$select public.fn_chamar_tarefa_automacoes()$j$);
  perform cron.schedule('recria-lembretes',   '*/5 * * * *', $j$select public.fn_chamar_tarefa_lembretes()$j$);
  perform cron.schedule('recria-assinaturas', '0 * * * *',   $j$select public.fn_chamar_tarefa('/api/tarefas/assinaturas')$j$);
  perform cron.schedule('recria-limpeza',     '15 3 * * *',  $j$select public.automacao_limpeza()$j$);
end $$;
