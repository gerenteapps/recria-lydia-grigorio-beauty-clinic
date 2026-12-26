-- =============================================================================
-- 0013_whatsapp_so_com_numero.sql · o agendador do WhatsApp só conta lembrete com o número ligado (16/12/2026)
-- A UAZAPI ficou opcional para publicar (decisão do Arthur, 16/12/2026): o sistema pode ir ao ar sem o número.
-- Os compromissos com lead criam lembretes pendentes (gatilho da 0010), e só a fila deles já fazia o pg_cron
-- chamar /api/tarefas/whatsapp a cada minuto, que responde 503 sem o WhatsApp configurado. Agora um lembrete
-- só conta como trabalho com o canal da empresa fora de 'desconectado' (sem número, o canal nunca sai dele).
-- A IA e as mídias já dependem de mensagem recebida, que só chega com o número. Quando o número liga (Atualizar
-- o sistema, no Studio), os lembretes que ficaram para trás seguem as regras de lembretes.ts: o que já passou
-- não vai.
-- =============================================================================

create or replace function fn_whatsapp_tem_trabalho() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from lembrete_whatsapp l
                  where l.status = 'pendente' and l.enviar_em <= now() and (l.posse_ate is null or l.posse_ate < now())
                    and exists (select 1 from whatsapp_canal c where c.empresa_id = l.empresa_id and c.estado <> 'desconectado'))
      or exists (select 1 from ia_fila f where f.responder_em <= now() and (f.posse_ate is null or f.posse_ate < now()))
      or exists (select 1 from mensagem m where m.midia_status = 'pendente' and m.midia_tentativas < 5 and m.criado_em < now() - interval '1 minute')
      or exists (select 1 from whatsapp_canal c where c.estado <> 'desconectado' and (c.saude_conferida_em is null or c.saude_conferida_em < now() - interval '5 minutes'));
$$;
revoke execute on function fn_whatsapp_tem_trabalho() from public, anon, authenticated;
