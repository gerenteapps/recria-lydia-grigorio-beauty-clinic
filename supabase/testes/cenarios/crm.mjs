// cenarios/crm.mjs · 0002_crm: mover_lead, linha do tempo, status pela etapa, notas, RLS, grants.
// Usa ids.ADMIN / ids.MEMBRO / ids.USUARIO_B deixados por base.mjs e os 8 leads do seed.
export default async function cenariosDoCrm({ db, q, um, n, linhasAfetadas, espera, esperaErro, como, voltar, cenario, ids }) {
  const etapaId = async (nome, empresa = ids.EMPRESA) => (await um(`select id from etapa where empresa_id = $1::uuid and nome = $2`, [empresa, nome])).id;

  await cenario('11. seed do CRM: 8 leads nas etapas certas, status derivado (Ganho→ganho, Perdido→perdido), evento "criado" por lead (ator sistema)', async () => {
    const porEtapa = await q(`select e.nome, count(l.id)::int as n from etapa e left join lead l on l.etapa_id = e.id where e.empresa_id = $1::uuid group by e.nome, e.posicao order by e.posicao`, [ids.EMPRESA]);
    espera(porEtapa.map((x) => `${x.nome}:${x.n}`).join(' ') === 'Novo:2 Contato:2 Proposta:2 Ganho:1 Perdido:1', porEtapa.map((x) => `${x.nome}:${x.n}`).join(' '));
    espera((await um(`select status from lead where id = $1::uuid`, [ids.LEAD[7]])).status === 'ganho', 'Patrícia devia estar ganha');
    espera((await um(`select status from lead where id = $1::uuid`, [ids.LEAD[8]])).status === 'perdido', 'Diego devia estar perdido');
    espera((await um(`select status from lead where id = $1::uuid`, [ids.LEAD[1]])).status === 'ativo', 'Mariana ativa');
    const ev = await um(`select tipo, ator, dados->'etapa'->>'para_nome' as para from lead_evento where lead_id = $1::uuid order by id limit 1`, [ids.LEAD[1]]);
    espera(ev.tipo === 'criado' && ev.ator === 'sistema' && ev.para === 'Novo', `evento criado: ${JSON.stringify(ev)}`);
    espera((await n(`select count(*) as n from lead_evento where tipo = 'nota'`)) === 4, '4 notas do seed na linha do tempo');
    espera((await n(`select count(*) as n from lead where 'vip' = any(etiquetas)`)) === 2, 'duas etiquetas vip');
  });

  await cenario('12. mover_lead (admin): Novo → Proposta muda etapa, etapa_desde, grava mudou_etapa com de/para (id e nome), ator usuario e criado_por', async () => {
    const antes = await um(`select etapa_desde from lead where id = $1::uuid`, [ids.LEAD[1]]);
    await como(ids.ADMIN);
    const l = await um(`select id, etapa_id, funil_id, status, etapa_desde from mover_lead($1::uuid, $2::uuid)`, [ids.LEAD[1], await etapaId('Proposta')]);
    espera(l.etapa_id === (await etapaId('Proposta')) && l.status === 'ativo', `lead movido: ${JSON.stringify(l)}`);
    espera(new Date(l.etapa_desde) > new Date(antes.etapa_desde), 'etapa_desde devia avançar');
    const ev = await um(`select tipo, ator, criado_por, dados from lead_evento where lead_id = $1::uuid order by id desc limit 1`, [ids.LEAD[1]]);
    espera(ev.tipo === 'mudou_etapa' && ev.ator === 'usuario' && ev.criado_por === ids.ADMIN, `evento: ${JSON.stringify(ev)}`);
    const et = ev.dados.etapa;
    espera(et.de_nome === 'Novo' && et.para_nome === 'Proposta' && et.de_id && et.para_id === l.etapa_id, `dados.etapa: ${JSON.stringify(et)}`);
    await voltar();
  });

  await cenario('13. etapa ganho/perdido fecha o lead (status), voltar a normal reabre; mover para etapa inexistente ou de outra empresa → P0002', async () => {
    const novoDaB = await etapaId('Novo', ids.EMPRESA_B); // lido antes de entrar como admin: a RLS esconderia
    await como(ids.ADMIN);
    espera((await um(`select status from mover_lead($1::uuid, $2::uuid)`, [ids.LEAD[1], await etapaId('Ganho')])).status === 'ganho', 'Ganho → status ganho');
    espera((await um(`select status from mover_lead($1::uuid, $2::uuid)`, [ids.LEAD[1], await etapaId('Perdido')])).status === 'perdido', 'Perdido → status perdido');
    espera((await um(`select status from mover_lead($1::uuid, $2::uuid)`, [ids.LEAD[1], await etapaId('Contato')])).status === 'ativo', 'Contato → status ativo');
    await esperaErro(`select mover_lead($1::uuid, $2::uuid)`, 'P0002', [ids.LEAD[1], novoDaB]);
    await esperaErro(`select mover_lead($1::uuid, '00000000-0000-0000-0000-0000000000ff'::uuid)`, 'P0002', [ids.LEAD[1]]);
    await esperaErro(`select mover_lead($1::uuid, $2::uuid)`, 'P0002', [ids.LEAD_B, await etapaId('Contato')]); // lead da outra empresa: invisível
    espera((await n(`select count(*) as n from lead_evento where lead_id = $1::uuid and tipo = 'mudou_etapa'`, [ids.LEAD[1]])) === 4, '4 movimentos registrados');
    await voltar();
  });

  await cenario('14. membro cria lead (empresa_id, criado_por e funil pelo padrão), troca responsável (evento), arquiva (evento mudou_status); não apaga; admin apaga', async () => {
    await como(ids.MEMBRO);
    const novo = await um(`insert into lead (nome, telefone, etapa_id, valor_estimado_centavos, etiquetas) values ('Lead do Membro', '+5511900000000', $1::uuid, 5000, '{"teste"}') returning id, empresa_id, criado_por, funil_id, status`, [await etapaId('Novo')]);
    espera(novo.empresa_id === ids.EMPRESA && novo.criado_por === ids.MEMBRO && novo.status === 'ativo', `novo lead: ${JSON.stringify(novo)}`);
    espera(novo.funil_id === (await um(`select funil_id from etapa where id = $1::uuid`, [await etapaId('Novo')])).funil_id, 'funil derivado da etapa');
    ids.LEAD_MEMBRO = novo.id;
    espera((await linhasAfetadas(`update lead set responsavel_id = $2::uuid where id = $1::uuid`, [novo.id, ids.ADMIN])) === 1, 'trocar responsável');
    const ev = await um(`select tipo, descricao, dados from lead_evento where lead_id = $1::uuid order by id desc limit 1`, [novo.id]);
    espera(ev.tipo === 'mudou_responsavel' && ev.dados.para_id === ids.ADMIN && /Respons/.test(ev.descricao), `evento responsável: ${JSON.stringify(ev)}`);
    espera((await linhasAfetadas(`update lead set status = 'arquivado' where id = $1::uuid`, [novo.id])) === 1, 'arquivar');
    const ev2 = await um(`select tipo, dados from lead_evento where lead_id = $1::uuid order by id desc limit 1`, [novo.id]);
    espera(ev2.tipo === 'mudou_status' && ev2.dados.para === 'arquivado', `evento status: ${JSON.stringify(ev2)}`);
    espera((await linhasAfetadas(`delete from lead where id = $1::uuid`, [novo.id])) === 0, 'membro não apaga lead');
    await esperaErro(`insert into lead_evento (empresa_id, lead_id, tipo, descricao) values ($1::uuid, $2::uuid, 'x', 'x')`, '42501', [ids.EMPRESA, novo.id]);
    await esperaErro(`insert into funil (nome) values ('Funil do membro')`, '42501');
    espera((await linhasAfetadas(`update etapa set nome = 'x' where id = $1::uuid`, [await etapaId('Novo')])) === 0, 'membro não edita etapa (RLS: 0 linhas)');
    await voltar();
    await como(ids.ADMIN);
    espera((await linhasAfetadas(`delete from lead where id = $1::uuid`, [novo.id])) === 1, 'admin apaga lead');
    espera((await n(`select count(*) as n from lead_evento where lead_id = $1::uuid`, [novo.id])) === 0, 'eventos caem em cascata');
    await voltar();
  });

  await cenario('15. notas: membro cria (criado_por padrão, evento "nota"), apaga a própria, não apaga a do seed (admin apaga); texto vazio recusado', async () => {
    await como(ids.MEMBRO);
    const nota = await um(`insert into lead_nota (lead_id, texto) values ($1::uuid, 'Nota do membro') returning id, empresa_id, criado_por`, [ids.LEAD[2]]);
    espera(nota.empresa_id === ids.EMPRESA && nota.criado_por === ids.MEMBRO, `nota: ${JSON.stringify(nota)}`);
    const ev = await um(`select tipo, descricao, ator, criado_por from lead_evento where lead_id = $1::uuid order by id desc limit 1`, [ids.LEAD[2]]);
    espera(ev.tipo === 'nota' && ev.descricao === 'Nota do membro' && ev.ator === 'usuario' && ev.criado_por === ids.MEMBRO, `evento nota: ${JSON.stringify(ev)}`);
    await esperaErro(`insert into lead_nota (lead_id, texto) values ($1::uuid, '   ')`, '23514', [ids.LEAD[2]]);
    espera((await linhasAfetadas(`delete from lead_nota where id = '00000000-0000-0000-0000-00000000b001'::uuid`)) === 0, 'membro não apaga nota de outro');
    espera((await linhasAfetadas(`delete from lead_nota where id = $1::uuid`, [nota.id])) === 1, 'membro apaga a própria');
    await esperaErro(`update lead_nota set texto = 'x' where id = '00000000-0000-0000-0000-00000000b001'::uuid`, '42501');
    await voltar();
    await como(ids.ADMIN);
    espera((await linhasAfetadas(`delete from lead_nota where id = '00000000-0000-0000-0000-00000000b004'::uuid`)) === 1, 'admin apaga nota do seed');
    await voltar();
  });

  await cenario('16. ator pela GUC recria.ator: "automacao" marca o evento; admin gerencia funil/etapas (insert, update, delete em cascata); funil padrão único', async () => {
    await como(ids.ADMIN);
    await db.query(`select set_config('recria.ator', 'automacao', false)`);
    await um(`select id from mover_lead($1::uuid, $2::uuid)`, [ids.LEAD[2], await etapaId('Contato')]);
    const ev = await um(`select ator, criado_por from lead_evento where lead_id = $1::uuid order by id desc limit 1`, [ids.LEAD[2]]);
    espera(ev.ator === 'automacao' && ev.criado_por === ids.ADMIN, `ator: ${JSON.stringify(ev)}`);
    await db.query(`select set_config('recria.ator', '', false)`);
    const f = await um(`insert into funil (nome, posicao) values ('Pós-venda', 1) returning id, empresa_id, padrao`);
    espera(f.empresa_id === ids.EMPRESA && f.padrao === false, 'funil novo do admin');
    await esperaErro(`update funil set padrao = true where id = $1::uuid`, '23505', [f.id]); // já existe um padrão
    const e1 = await um(`insert into etapa (funil_id, nome, posicao) values ($1::uuid, 'Onboarding', 1) returning id, empresa_id`, [f.id]);
    espera(e1.empresa_id === ids.EMPRESA, 'etapa nova herda a empresa');
    await esperaErro(`insert into etapa (funil_id, nome, posicao, empresa_id) values ($1::uuid, 'Invasora', 1, $2::uuid)`, '42501', [f.id, ids.EMPRESA_B]);
    // mover um lead para o funil novo troca o funil_id
    const l = await um(`select funil_id from mover_lead($1::uuid, $2::uuid)`, [ids.LEAD[3], e1.id]);
    espera(l.funil_id === f.id, 'lead devia trocar de funil junto com a etapa');
    await esperaErro(`delete from funil where id = $1::uuid`, '23001', [f.id]); // funil com lead não se apaga (restrict)
    await um(`select id from mover_lead($1::uuid, $2::uuid)`, [ids.LEAD[3], await etapaId('Contato')]);
    espera((await linhasAfetadas(`delete from funil where id = $1::uuid`, [f.id])) === 1, 'admin apaga o funil vazio');
    espera((await n(`select count(*) as n from etapa where id = $1::uuid`, [e1.id])) === 0, 'etapas caem em cascata');
    await voltar();
  });

  await cenario('17b. chaves compostas: a empresa B não anota no lead da demo nem põe alguém da demo como responsável (23503), mesmo sabendo os ids', async () => {
    await como(ids.USUARIO_B);
    await esperaErro(`insert into lead_nota (lead_id, texto) values ($1::uuid, 'Nota intrusa')`, '23503', [ids.LEAD[1]]);
    await esperaErro(`update lead set responsavel_id = $2::uuid where id = $1::uuid`, '23503', [ids.LEAD_B, ids.ADMIN]);
    espera((await linhasAfetadas(`update lead set responsavel_id = $2::uuid where id = $1::uuid`, [ids.LEAD_B, ids.USUARIO_B])) === 1, 'responsável da própria empresa vale');
    await voltar();
    espera((await n(`select count(*) as n from lead_evento where lead_id = $1::uuid and empresa_id <> $2::uuid`, [ids.LEAD[1], ids.EMPRESA])) === 0, 'nenhum evento de outra empresa no lead da demo');
  });

  await cenario('17. anon não lê nada do CRM; service_role passa pela RLS (bypass)', async () => {
    await como(null, 'anon');
    for (const t of ['funil', 'etapa', 'lead', 'lead_nota', 'lead_evento']) await esperaErro(`select * from ${t}`, '42501');
    await voltar();
    await como(null, 'service_role');
    espera((await n(`select count(*) as n from lead`)) >= 9, 'service_role vê todas as empresas');
    await voltar();
  });
}
