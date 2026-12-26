// cenarios/whatsapp.mjs · 0010_whatsapp: a chave do telefone, a entrada pelo webhook (lead novo, repetida,
// mesma conversa), o recibo que só avança, os lembretes do compromisso, a fila da IA e a RLS.
// Usa ids.ADMIN / ids.MEMBRO / ids.USUARIO_B / ids.EMPRESA / ids.EMPRESA_B deixados por base.mjs.
export default async function cenariosDoWhatsapp({ q, um, n, linhasAfetadas, espera, esperaErro, como, voltar, cenario, ids }) {
  const chave = async (t) => (await um(`select fn_chave_do_telefone($1) as c`, [t])).c;
  const registrar = async (telefone, nome, direcao, texto, idExterno, extra = {}) =>
    um(`select * from whatsapp_registrar($1, $2, $3, $4, $5, $6, $7, $8, $9)`, [
      telefone, nome, direcao, extra.tipo ?? 'texto', texto, idExterno, extra.enviadaEm ?? new Date().toISOString(), extra.midia ?? false, extra.midiaNome ?? null,
    ]);

  await cenario('W1. a chave do telefone: máscara, JID, device, celular sem o 9, fixo, tronco 0, internacional e grupo', async () => {
    const casos = [
      ['+55 (11) 99999-8888', '5511999998888'],
      ['5511999998888@s.whatsapp.net', '5511999998888'],
      ['5511999998888:12@s.whatsapp.net', '5511999998888'],
      ['551199998888', '5511999998888'],      // celular sem o 9 ganha o 9
      ['1199998888', '5511999998888'],        // DDD + 8, celular
      ['11 3333-4444', '551133334444'],       // fixo fica com 8
      ['551133334444', '551133334444'],
      ['5511099998888', '5511999998888'],     // tronco 0 sai e o celular ganha o 9
      ['14155552671', '14155552671'],         // não é do Brasil: fica como veio
      ['120363012345678901@g.us', null],      // grupo nunca é pessoa
      ['123', null],
      [null, null],
    ];
    for (const [entrada, esperado] of casos) {
      const c = await chave(entrada);
      espera(c === esperado, `${entrada} → ${c} (esperava ${esperado})`);
    }
  });

  await cenario('W2. o lead guarda a chave pelo gatilho (insert e troca de telefone)', async () => {
    await como(ids.ADMIN);
    const etapa = (await um(`select e.id from etapa e join funil f on f.id = e.funil_id where f.empresa_id = $1::uuid and f.padrao and e.tipo = 'normal' order by e.posicao limit 1`, [ids.EMPRESA])).id;
    const l = await um(`insert into lead (nome, telefone, etapa_id) values ('Chave do Telefone', '(21) 98888-7777', $1::uuid) returning id, telefone_chave`, [etapa]);
    espera(l.telefone_chave === '5521988887777', `chave no insert: ${l.telefone_chave}`);
    await linhasAfetadas(`update lead set telefone = '+55 21 3222-1111' where id = $1::uuid`, [l.id]);
    espera((await um(`select telefone_chave from lead where id = $1::uuid`, [l.id])).telefone_chave === '552132221111', 'chave na troca');
    await linhasAfetadas(`delete from lead where id = $1::uuid`, [l.id]);
    await voltar();
  });

  await cenario('W3. webhook: número novo vira lead no 1º passo do funil padrão (origem WhatsApp); repetida não grava de novo; a 2ª mensagem cai no mesmo lead', async () => {
    const r1 = await registrar('5531977776666@s.whatsapp.net', 'Joana Paciente', 'entrada', 'Oi, queria marcar um horário', 'wa-1');
    espera(r1.lead_novo === true && r1.repetida === false && r1.lead_id && r1.mensagem_id, `1ª: ${JSON.stringify(r1)}`);
    const lead = await um(`select l.nome, l.telefone, l.telefone_chave, l.origem, l.nao_lidas, l.ultima_mensagem_texto, e.posicao, f.padrao
                             from lead l join etapa e on e.id = l.etapa_id join funil f on f.id = l.funil_id where l.id = $1::uuid`, [r1.lead_id]);
    espera(lead.nome === 'Joana Paciente' && lead.telefone === '+5531977776666' && lead.telefone_chave === '5531977776666' && lead.origem === 'WhatsApp', `lead: ${JSON.stringify(lead)}`);
    espera(lead.padrao === true && lead.nao_lidas === 1 && lead.ultima_mensagem_texto === 'Oi, queria marcar um horário', `lead: ${JSON.stringify(lead)}`);
    const ev = await um(`select tipo, ator from lead_evento where lead_id = $1::uuid order by id limit 1`, [r1.lead_id]);
    espera(ev.tipo === 'criado' && ev.ator === 'sistema', `evento: ${JSON.stringify(ev)}`);
    const rep = await registrar('5531977776666@s.whatsapp.net', 'Joana Paciente', 'entrada', 'Oi, queria marcar um horário', 'wa-1');
    espera(rep.repetida === true && rep.mensagem_id === r1.mensagem_id && rep.lead_id === r1.lead_id, `repetida: ${JSON.stringify(rep)}`);
    const r2 = await registrar('31977776666', 'Joana', 'entrada', null, 'wa-2', { tipo: 'audio', midia: true });
    espera(r2.lead_id === r1.lead_id && r2.lead_novo === false && r2.repetida === false, `2ª: ${JSON.stringify(r2)}`);
    const m2 = await um(`select tipo, midia_status, autor, status from mensagem where id = $1::uuid`, [r2.mensagem_id]);
    espera(m2.tipo === 'audio' && m2.midia_status === 'pendente' && m2.autor === 'lead' && m2.status === 'recebida', `áudio: ${JSON.stringify(m2)}`);
    const depois = await um(`select nao_lidas, ultima_mensagem_texto from lead where id = $1::uuid`, [r1.lead_id]);
    espera(depois.nao_lidas === 2 && depois.ultima_mensagem_texto === 'Áudio', `contadores: ${JSON.stringify(depois)}`);
    espera((await n(`select count(*)::int as n from mensagem where lead_id = $1::uuid`, [r1.lead_id])) === 2, 'duas mensagens, nenhuma repetida');
    ids.LEAD_WHATS = r1.lead_id;
    await esperaErro(`select * from whatsapp_registrar('120363@g.us', 'Grupo', 'entrada', 'texto', 'oi', 'wa-g', now(), false, null)`, '22023');
  });

  await cenario('W4. a mensagem do celular (fora do Studio) entra como saída do "celular" e pausa a IA por 12 h; o recibo só avança', async () => {
    const r = await registrar('5531977776666', null, 'saida', 'Oi Joana, tudo bem? Temos horário amanhã', 'wa-3');
    const m = await um(`select autor, status, direcao from mensagem where id = $1::uuid`, [r.mensagem_id]);
    espera(m.autor === 'celular' && m.status === 'enviada' && m.direcao === 'saida', `saída do celular: ${JSON.stringify(m)}`);
    const pausa = await um(`select ia_pausada_ate > now() + interval '11 hours' as pausada, nao_lidas from lead where id = $1::uuid`, [r.lead_id]);
    espera(pausa.pausada === true && pausa.nao_lidas === 2, `pausa e não lidas: ${JSON.stringify(pausa)}`);
    espera((await um(`select whatsapp_atualizar_status(array['wa-3'], 'entregue') as n`)).n === 1, 'enviada → entregue');
    espera((await um(`select whatsapp_atualizar_status(array['wa-3'], 'lida') as n`)).n === 1, 'entregue → lida');
    espera((await um(`select whatsapp_atualizar_status(array['wa-3'], 'entregue') as n`)).n === 0, 'lida não volta a entregue');
    espera((await um(`select whatsapp_atualizar_status(array['wa-1'], 'lida') as n`)).n === 0, 'recibo não mexe em mensagem de entrada');
    espera((await um(`select status from mensagem where id_externo = 'wa-3'`)).status === 'lida', 'ficou lida');
  });

  await cenario('W5. lembretes do compromisso: confirmação na hora, 24 h e 2 h; remarcar reagenda; cancelar pula; sem lead não agenda', async () => {
    await como(ids.ADMIN);
    const inicio = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const fim = new Date(inicio.getTime() + 30 * 60 * 1000);
    const c = await um(`insert into compromisso (lead_id, titulo, inicio_em, fim_em) values ($1::uuid, 'Avaliação', $2, $3) returning id`, [ids.LEAD_WHATS, inicio.toISOString(), fim.toISOString()]);
    await voltar();
    const ls = await q(`select tipo, status, enviar_em from lembrete_whatsapp where compromisso_id = $1::uuid order by tipo`, [c.id]);
    espera(ls.map((l) => `${l.tipo}:${l.status}`).join(' ') === '24h:pendente 2h:pendente confirmacao:pendente', `lembretes: ${ls.map((l) => `${l.tipo}:${l.status}`).join(' ')}`);
    const l24 = ls.find((l) => l.tipo === '24h');
    espera(Math.abs(new Date(l24.enviar_em).getTime() - (inicio.getTime() - 24 * 3600 * 1000)) < 2000, '24 h antes');
    // remarcar para daqui a 3 h: o de 24 h pula (já passou), o de 2 h vai para 1 h a partir de agora
    const novo = new Date(Date.now() + 3 * 60 * 60 * 1000);
    await como(ids.ADMIN);
    await linhasAfetadas(`update compromisso set inicio_em = $2, fim_em = $3 where id = $1::uuid`, [c.id, novo.toISOString(), new Date(novo.getTime() + 1800000).toISOString()]);
    await voltar();
    const rem = Object.fromEntries((await q(`select tipo, status from lembrete_whatsapp where compromisso_id = $1::uuid`, [c.id])).map((l) => [l.tipo, l.status]));
    espera(rem['24h'] === 'pulado' && rem['2h'] === 'pendente' && rem.confirmacao === 'pendente', `remarcado: ${JSON.stringify(rem)}`);
    await como(ids.ADMIN);
    await linhasAfetadas(`update compromisso set status = 'cancelado' where id = $1::uuid`, [c.id]);
    await voltar();
    espera((await n(`select count(*)::int as n from lembrete_whatsapp where compromisso_id = $1::uuid and status = 'pendente'`, [c.id])) === 0, 'cancelado: nada pendente');
    await como(ids.ADMIN);
    const sem = await um(`insert into compromisso (titulo, inicio_em, fim_em) values ('Sem lead', $1, $2) returning id`, [inicio.toISOString(), fim.toISOString()]);
    await voltar();
    espera((await n(`select count(*)::int as n from lembrete_whatsapp where compromisso_id = $1::uuid and status = 'pendente'`, [sem.id])) === 0, 'sem lead: nada pendente');
  });

  await cenario('W5b. reivindicar lembretes vencidos traz o lead e o compromisso, e não pega o mesmo duas vezes', async () => {
    await como(ids.ADMIN);
    const inicio = new Date(Date.now() + 26 * 60 * 60 * 1000);
    const c = await um(`insert into compromisso (lead_id, titulo, inicio_em, fim_em) values ($1::uuid, 'Retorno', $2, $3) returning id`, [ids.LEAD_WHATS, inicio.toISOString(), new Date(inicio.getTime() + 1800000).toISOString()]);
    await voltar();
    const pegos = await q(`select tipo, lead_id, telefone_chave, lead_nome, status_do_compromisso, empresa_nome from whatsapp_reivindicar_lembretes(20) where compromisso_id = $1::uuid`, [c.id]);
    espera(pegos.length === 1 && pegos[0].tipo === 'confirmacao' && pegos[0].telefone_chave === '5531977776666' && pegos[0].status_do_compromisso === 'agendado', `pegou: ${JSON.stringify(pegos)}`);
    espera((await q(`select * from whatsapp_reivindicar_lembretes(20) where compromisso_id = $1::uuid`, [c.id])).length === 0, 'em posse: não pega de novo');
    await como(ids.ADMIN);
    await linhasAfetadas(`update compromisso set status = 'cancelado' where id = $1::uuid`, [c.id]);
    await voltar();
  });

  await cenario('W6. fila da IA: debounce (8 s, depois 5 s, teto de 25 s), reivindicar não pega duas vezes, concluir sai só sem mensagem nova', async () => {
    const t1 = new Date((await um(`select ia_enfileirar($1::uuid) as t`, [ids.LEAD_WHATS])).t).getTime();
    espera(t1 - Date.now() > 6000 && t1 - Date.now() <= 9000, `1ª: +${t1 - Date.now()} ms`);
    const t2 = new Date((await um(`select ia_enfileirar($1::uuid) as t`, [ids.LEAD_WHATS])).t).getTime();
    espera(t2 - Date.now() > 3000 && t2 - Date.now() <= 6000, `2ª: +${t2 - Date.now()} ms`);
    espera((await q(`select * from ia_reivindicar(5)`)).length === 0, 'ainda não venceu');
    await linhasAfetadas(`update ia_fila set responder_em = now() - interval '1 second' where lead_id = $1::uuid`, [ids.LEAD_WHATS]);
    const pegas = await q(`select lead_id, responder_em from ia_reivindicar(5)`);
    espera(pegas.length === 1 && pegas[0].lead_id === ids.LEAD_WHATS, `pegou: ${JSON.stringify(pegas)}`);
    espera((await q(`select * from ia_reivindicar(5)`)).length === 0, 'em posse: não pega de novo');
    // chegou mensagem nova durante o turno: concluir com o responder_em antigo não tira da fila
    await um(`select ia_enfileirar($1::uuid) as t`, [ids.LEAD_WHATS]);
    espera((await um(`select ia_concluir($1::uuid, $2) as saiu`, [ids.LEAD_WHATS, pegas[0].responder_em])).saiu === false, 'mensagem nova: fica para outro turno');
    espera((await um(`select posse_ate is null as solta from ia_fila where lead_id = $1::uuid`, [ids.LEAD_WHATS])).solta === true, 'posse solta');
    const atual = await um(`select responder_em from ia_fila where lead_id = $1::uuid`, [ids.LEAD_WHATS]);
    espera((await um(`select ia_concluir($1::uuid, $2) as saiu`, [ids.LEAD_WHATS, atual.responder_em])).saiu === true, 'sem nada novo: sai da fila');
    espera((await n(`select count(*)::int as n from ia_fila`)) === 0, 'fila vazia');
  });

  await cenario('W7. RLS: membro lê a conversa e grava só a própria saída "enviando"; não configura a IA; a outra empresa e o anon não veem', async () => {
    await como(ids.MEMBRO);
    espera((await n(`select count(*)::int as n from mensagem where lead_id = $1::uuid`, [ids.LEAD_WHATS])) >= 3, 'membro lê a conversa');
    const ok = await um(`insert into mensagem (empresa_id, lead_id, direcao, autor, autor_id, texto, status) values ($1::uuid, $2::uuid, 'saida', 'usuario', $3::uuid, 'Olá!', 'enviando') returning id`, [ids.EMPRESA, ids.LEAD_WHATS, ids.MEMBRO]);
    espera(!!ok.id, 'membro envia a própria mensagem');
    espera((await um(`select ia_pausada_ate > now() as pausada from lead where id = $1::uuid`, [ids.LEAD_WHATS])).pausada === true, 'a resposta da pessoa pausa a IA');
    await esperaErro(`insert into mensagem (empresa_id, lead_id, direcao, autor, texto, status) values ($1::uuid, $2::uuid, 'entrada', 'lead', 'forjada', 'recebida')`, '42501', [ids.EMPRESA, ids.LEAD_WHATS]);
    await esperaErro(`insert into mensagem (empresa_id, lead_id, direcao, autor, autor_id, texto, status) values ($1::uuid, $2::uuid, 'saida', 'ia', $3::uuid, 'como IA', 'enviando')`, '42501', [ids.EMPRESA, ids.LEAD_WHATS, ids.MEMBRO]);
    await esperaErro(`update mensagem set texto = 'mudei' where lead_id = $1::uuid`, '42501', [ids.LEAD_WHATS]); // sem grant de update: ninguém edita mensagem pela API
    espera((await linhasAfetadas(`update ia_config set ativa = true`)) === 0, 'membro não liga a IA');
    espera((await linhasAfetadas(`update whatsapp_lembretes set lembrete_2h_ativo = false`)) === 0, 'membro não mexe nos lembretes');
    await esperaErro(`select * from whatsapp_registrar('5511900001111', 'x', 'entrada', 'texto', 'oi', 'x', now(), false, null)`, '42501');
    await esperaErro(`select ia_enfileirar($1::uuid)`, '42501', [ids.LEAD_WHATS]);
    await voltar();
    await como(ids.ADMIN);
    espera((await linhasAfetadas(`update ia_config set ativa = true, dados_da_empresa = 'Clínica, seg a sex' where empresa_id = $1::uuid`, [ids.EMPRESA])) === 1, 'admin liga a IA');
    espera((await linhasAfetadas(`update whatsapp_lembretes set lembrete_2h_ativo = false where empresa_id = $1::uuid`, [ids.EMPRESA])) === 1, 'admin mexe nos lembretes');
    await esperaErro(`update ia_config set circuito_aberto_ate = now()`, '42501');
    await voltar();
    await como(ids.USUARIO_B);
    espera((await n(`select count(*)::int as n from mensagem`)) === 0, 'a outra empresa não vê a conversa');
    espera((await n(`select count(*)::int as n from ia_config where empresa_id = $1::uuid`, [ids.EMPRESA])) === 0, 'nem a configuração');
    await voltar();
    await como(null, 'anon');
    await esperaErro(`select count(*) from mensagem`, '42501');
    await voltar();
  });

  await cenario('W8. o cron só chama /api/tarefas/whatsapp com trabalho; empresa nova ganha as linhas de configuração', async () => {
    await linhasAfetadas(`update lembrete_whatsapp set status = 'pulado' where status = 'pendente'`);
    await linhasAfetadas(`update mensagem set midia_status = 'pronta' where midia_status = 'pendente'`);
    await linhasAfetadas(`update whatsapp_canal set estado = 'desconectado'`);
    espera((await um(`select fn_whatsapp_tem_trabalho() as t`)).t === false, 'sem trabalho');
    await linhasAfetadas(`update whatsapp_canal set estado = 'conectado', saude_conferida_em = now() - interval '6 minutes' where empresa_id = $1::uuid`, [ids.EMPRESA]);
    espera((await um(`select fn_whatsapp_tem_trabalho() as t`)).t === true, 'conferência do número vencida');
    await linhasAfetadas(`update whatsapp_canal set saude_conferida_em = now()`);
    espera((await um(`select fn_whatsapp_tem_trabalho() as t`)).t === false, 'conferida há pouco');
    const e = await um(`insert into empresa (nome, slug) values ('Empresa Nova', 'empresa-nova-wpp') returning id`);
    espera((await n(`select count(*)::int as n from whatsapp_canal where empresa_id = $1::uuid`, [e.id])) === 1, 'canal da empresa nova');
    espera((await n(`select count(*)::int as n from ia_config where empresa_id = $1::uuid and ativa = false`, [e.id])) === 1, 'IA nasce desligada');
    espera((await n(`select count(*)::int as n from whatsapp_lembretes where empresa_id = $1::uuid and confirmacao_ativa`, [e.id])) === 1, 'lembretes nascem ligados');
    await linhasAfetadas(`delete from empresa where id = $1::uuid`, [e.id]);
  });

  // 0013 (16/12/2026): a UAZAPI ficou opcional para publicar. Sem o número, o canal fica 'desconectado' e o lembrete
  // vencido não pode fazer o pg_cron chamar a tarefa a cada minuto (ela responde 503 sem o WhatsApp configurado).
  await cenario('W8b. sem o número, lembrete vencido não chama a tarefa; com o canal ligado, chama', async () => {
    await linhasAfetadas(`update lembrete_whatsapp set status = 'pulado' where status = 'pendente'`);
    await linhasAfetadas(`update mensagem set midia_status = 'pronta' where midia_status = 'pendente'`);
    await linhasAfetadas(`delete from ia_fila`);
    await como(ids.ADMIN);
    const inicio = new Date(Date.now() + 26 * 60 * 60 * 1000);
    const c = await um(`insert into compromisso (lead_id, titulo, inicio_em, fim_em) values ($1::uuid, 'Sem número', $2, $3) returning id`, [ids.LEAD_WHATS, inicio.toISOString(), new Date(inicio.getTime() + 1800000).toISOString()]);
    await voltar();
    espera((await n(`select count(*)::int as n from lembrete_whatsapp where compromisso_id = $1::uuid and status = 'pendente' and enviar_em <= now()`, [c.id])) === 1, 'a confirmação vence na hora');
    await linhasAfetadas(`update whatsapp_canal set estado = 'desconectado'`);
    espera((await um(`select fn_whatsapp_tem_trabalho() as t`)).t === false, 'sem o número: o lembrete espera, sem chamar a tarefa');
    await linhasAfetadas(`update whatsapp_canal set estado = 'conectado', saude_conferida_em = now() where empresa_id = $1::uuid`, [ids.EMPRESA]);
    espera((await um(`select fn_whatsapp_tem_trabalho() as t`)).t === true, 'com o número: o lembrete vencido chama a tarefa');
    await como(ids.ADMIN);
    await linhasAfetadas(`update compromisso set status = 'cancelado' where id = $1::uuid`, [c.id]);
    await voltar();
  });
}
