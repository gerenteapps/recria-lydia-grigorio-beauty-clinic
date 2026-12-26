// cenarios/card.mjs · 0012_card_do_lead: a foto só https, a IA desligada no lead, as respostas rápidas
// (todo mundo lê; só quem configura o WhatsApp grava; até 12) e o evento do card (autor 'sistema') que
// não vira a última mensagem do lead. Usa ids.ADMIN / ids.MEMBRO deixados por base.mjs.
export default async function cenariosDoCard({ q, um, n, espera, esperaErro, como, voltar, cenario, ids }) {
  await cenario('C1. a foto só aceita https; a IA desligada nasce falsa e o membro liga e desliga', async () => {
    await voltar();
    const lead = await um(`select id from lead limit 1`);
    espera(lead?.id, 'precisa de um lead (base.mjs)');
    await esperaErro(`update lead set foto_url = 'http://x.test/a.jpg' where id = '${lead.id}'`, '23514');
    await q(`update lead set foto_url = 'https://pps.whatsapp.net/v/t61/a.jpg', foto_buscada_em = now() where id = '${lead.id}'`);
    espera((await um(`select ia_desligada from lead where id = '${lead.id}'`)).ia_desligada === false, 'ia_desligada devia nascer falsa');
    await como(ids.MEMBRO, 'authenticated');
    await q(`update lead set ia_desligada = true where id = '${lead.id}'`);
    await voltar();
    espera((await um(`select ia_desligada from lead where id = '${lead.id}'`)).ia_desligada === true, 'o membro devia desligar a IA no lead');
    await q(`update lead set ia_desligada = false where id = '${lead.id}'`);
  });

  await cenario('C2. respostas rápidas: todo mundo lê; só quem configura o WhatsApp grava; até 12 por empresa', async () => {
    await voltar();
    await q(`delete from resposta_rapida`);
    await como(ids.ADMIN, 'authenticated');
    await q(`insert into resposta_rapida (texto, posicao) values ('Olá!', 0)`);
    await voltar();
    await como(ids.MEMBRO, 'authenticated');
    espera((await n(`select count(*)::int as n from resposta_rapida`)) === 1, 'o membro devia ler');
    await esperaErro(`insert into resposta_rapida (texto, posicao) values ('do membro', 1)`, '42501');
    await q(`delete from resposta_rapida`); // a RLS não deixa: não apaga nada
    await voltar();
    espera((await n(`select count(*)::int as n from resposta_rapida`)) === 1, 'o membro não podia apagar');
    await como(ids.ADMIN, 'authenticated');
    for (let i = 1; i < 12; i++) await q(`insert into resposta_rapida (texto, posicao) values ('Resposta ${i}', ${i})`);
    await esperaErro(`insert into resposta_rapida (texto, posicao) values ('A 13ª', 11)`, '23514');
    await q(`delete from resposta_rapida where posicao = 11`);
    await esperaErro(`insert into resposta_rapida (texto, posicao) values ('${'x'.repeat(41)}', 11)`, '23514');
    await voltar();
    await como(null, 'anon');
    await esperaErro(`select count(*) from resposta_rapida`, '42501');
    await voltar();
    await q(`delete from resposta_rapida`);
  });

  await cenario('C3. o evento do card (autor sistema) fica na conversa sem virar a última mensagem nem pausar a IA', async () => {
    await voltar();
    const lead = await um(`select id, empresa_id from lead limit 1`);
    await q(`update lead set ultima_mensagem_texto = 'antes', ultima_mensagem_em = now() - interval '1 hour', nao_lidas = 0, ia_pausada_ate = null where id = '${lead.id}'`);
    await q(`insert into mensagem (empresa_id, lead_id, direcao, autor, tipo, texto, status) values ('${lead.empresa_id}', '${lead.id}', 'saida', 'sistema', 'texto', 'Lead assumido por Ana', 'enviada')`);
    const l = await um(`select ultima_mensagem_texto, nao_lidas, ia_pausada_ate from lead where id = '${lead.id}'`);
    espera(l.ultima_mensagem_texto === 'antes' && l.nao_lidas === 0 && l.ia_pausada_ate === null, `o evento mexeu no lead: ${JSON.stringify(l)}`);
    await q(`delete from mensagem where lead_id = '${lead.id}' and autor = 'sistema'`);
  });
}
