-- =============================================================================
-- seed.sql · Recr.ia · dados de demonstração (projeto recria-demo e PGlite). Idempotente.
-- Uma empresa ("Clínica Bem Viver", a do SPEC_EXEMPLO) sem dono: o dono entra por um convite
-- de admin (no demo, `npm run sistema:convite -- --email …` na raiz da Recr.ia), como a publicação
-- faz com o e-mail do criador. Funil "Comercial" via fn_semear_empresa, 8 leads e notas.
-- Não cria usuário: no Supabase, a conta nasce no Auth com app_metadata.convite_id (gatilho da 0008).
-- Aplicar depois das migrations, pelo endpoint database/query (nunca como migration).
-- =============================================================================

do $$
declare
  v_empresa constant uuid := '00000000-0000-0000-0000-00000000e001';
begin
  if not exists (select 1 from empresa where id = v_empresa) then
    insert into empresa (id, nome, slug) values (v_empresa, 'Clínica Bem Viver', 'clinica-bem-viver');
    perform fn_semear_empresa(v_empresa);
  end if;
end $$;

-- Leads com id fixo (os cenários do PGlite e o e2e os referenciam). O gatilho grava "criado".
insert into lead (id, empresa_id, nome, telefone, email, funil_id, etapa_id, origem, valor_estimado_centavos, etiquetas, observacoes, etapa_desde, criado_em)
select v.id::uuid, e.empresa_id, v.nome, v.telefone, v.email, e.funil_id, e.id, v.origem, v.valor, v.etiquetas::text[], v.observacoes,
       now() - make_interval(days => v.dias), now() - make_interval(days => v.dias + 1)
  from (values
    ('00000000-0000-0000-0000-00000000a001', 'Mariana Lopes',   '+5511988880001', 'mariana@exemplo.com',  'Novo',     'Instagram',  18000, '{"primeira-consulta"}', 'Perguntou sobre avaliação inicial.', 0),
    ('00000000-0000-0000-0000-00000000a002', 'Carlos Henrique', '+5511988880002', 'carlos@exemplo.com',   'Novo',     'Indicação',  9700,  '{}',                    null, 2),
    ('00000000-0000-0000-0000-00000000a003', 'Fernanda Dias',   '+5521988880003', null,                   'Contato',  'Site',       25000, '{"vip"}',               'Prefere contato à tarde.', 4),
    ('00000000-0000-0000-0000-00000000a004', 'Rafael Martins',  '+5531988880004', 'rafael@exemplo.com',   'Contato',  'WhatsApp',   9700,  '{}',                    null, 1),
    ('00000000-0000-0000-0000-00000000a005', 'Juliana Prado',   '+5541988880005', 'juliana@exemplo.com',  'Proposta', 'Instagram',  38000, '{"vip","plano-anual"}', 'Pediu proposta do plano anual.', 6),
    ('00000000-0000-0000-0000-00000000a006', 'Bruno Carvalho',  null,             'bruno@exemplo.com',    'Proposta', 'Indicação',  19400, '{}',                    null, 9),
    ('00000000-0000-0000-0000-00000000a007', 'Patrícia Nunes',  '+5551988880007', 'patricia@exemplo.com', 'Ganho',    'Site',       9700,  '{"plano-mensal"}',      'Assinou o plano mensal.', 12),
    ('00000000-0000-0000-0000-00000000a008', 'Diego Almeida',   '+5561988880008', null,                   'Perdido',  'WhatsApp',   9700,  '{}',                    'Achou caro; voltar em 3 meses.', 15)
  ) as v(id, nome, telefone, email, etapa, origem, valor, etiquetas, observacoes, dias)
  join etapa e on e.empresa_id = '00000000-0000-0000-0000-00000000e001' and e.nome = v.etapa
on conflict (id) do nothing;

insert into lead_nota (id, empresa_id, lead_id, texto, criado_em)
select v.id::uuid, '00000000-0000-0000-0000-00000000e001', v.lead_id::uuid, v.texto, now() - make_interval(hours => v.horas)
  from (values
    ('00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000a001', 'Chegou pelo anúncio de dezembro. Quer agendar ainda esta semana.', 20),
    ('00000000-0000-0000-0000-00000000b002', '00000000-0000-0000-0000-00000000a003', 'Ligamos duas vezes sem resposta; mandar mensagem à tarde.', 30),
    ('00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000a005', 'Proposta enviada por e-mail com o plano anual e o mensal.', 48),
    ('00000000-0000-0000-0000-00000000b004', '00000000-0000-0000-0000-00000000a008', 'Motivo da perda: preço. Deixar no funil para reativar.', 72)
  ) as v(id, lead_id, texto, horas)
on conflict (id) do nothing;
