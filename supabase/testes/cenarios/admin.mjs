// cenarios/admin.mjs · 0009_admin: senha temporária (RPCs), permissões por pessoa (RLS + gatilho da
// empresa + fn_pode nas políticas que eram só do admin), acesso_log pelo gatilho do login, as
// métricas do sistema só para o admin e editar_usuario. Usa ADMIN, MEMBRO, USUARIO_B e EMPRESA da base.
export default async function cenariosDaAdministracao({ db, um, n, linhasAfetadas, espera, esperaErro, como, voltar, cenario, ids }) {
  const senhaTemporariaDe = async (id) => (await um(`select senha_temporaria, criado_por from usuario where id = $1::uuid`, [id]));
  const marcaNoAuth = async (id) => (await um(`select raw_app_meta_data->>'senha_temporaria' as m from auth.users where id = $1::uuid`, [id])).m;

  await cenario('A1. senha temporária: admin marca um membro da empresa (e registra quem criou) e a marca vai para o app_metadata do auth; membro não marca ninguém (42501) nem edita a coluna; outra empresa é P0002; a própria pessoa limpa; service_role marca', async () => {
    await como(ids.ADMIN);
    await db.query(`select marcar_senha_temporaria($1::uuid, true, true)`, [ids.MEMBRO]);
    let u = await senhaTemporariaDe(ids.MEMBRO);
    espera(u.senha_temporaria === true && u.criado_por === ids.ADMIN, `membro marcado: ${JSON.stringify(u)}`);
    await esperaErro(`select marcar_senha_temporaria($1::uuid, true)`, 'P0002', [ids.USUARIO_B]);
    await voltar();
    espera((await marcaNoAuth(ids.MEMBRO)) === 'true', 'o gatilho copia a marca para auth.users.raw_app_meta_data (vai no JWT)');

    await como(ids.MEMBRO);
    await esperaErro(`select marcar_senha_temporaria($1::uuid, true)`, '42501', [ids.ADMIN]);
    await esperaErro(`update usuario set senha_temporaria = false where id = $1::uuid`, '42501', [ids.MEMBRO]); // sem grant na coluna
    await db.query(`select limpar_minha_senha_temporaria()`);
    await voltar();
    u = await senhaTemporariaDe(ids.MEMBRO);
    espera(u.senha_temporaria === false && u.criado_por === ids.ADMIN, `membro limpou a própria: ${JSON.stringify(u)}`);
    espera((await marcaNoAuth(ids.MEMBRO)) === 'false', 'limpar tira a marca do app_metadata');
    const provedor = (await um(`select raw_app_meta_data->>'provider' as p from auth.users where id = $1::uuid`, [ids.MEMBRO])).p;
    espera(provedor === 'email', `o resto do app_metadata fica (provider: ${provedor})`);

    await como(null, 'service_role');
    await db.query(`select marcar_senha_temporaria($1::uuid, true)`, [ids.MEMBRO]);
    await voltar();
    espera((await senhaTemporariaDe(ids.MEMBRO)).senha_temporaria === true, 'service_role marca');
    await db.query(`update usuario set senha_temporaria = false where id = $1::uuid`, [ids.MEMBRO]); // fixture: volta ao normal
  });

  await cenario('A2. permissao_usuario: admin concede a um membro (empresa_id e criado_por por padrão); pessoa de outra empresa é recusada pelo gatilho (42501); membro não cria (42501) e lê só as suas; empresa B não vê; permissão fora do formato é 23514', async () => {
    await como(ids.ADMIN);
    const linha = await um(`insert into permissao_usuario (usuario_id, permissao) values ($1::uuid, 'crm.lead.apagar') returning empresa_id, criado_por, concedida`, [ids.MEMBRO]);
    espera(linha.empresa_id === ids.EMPRESA && linha.criado_por === ids.ADMIN && linha.concedida === true, `linha: ${JSON.stringify(linha)}`);
    await esperaErro(`insert into permissao_usuario (usuario_id, permissao) values ($1::uuid, 'crm.lead.apagar')`, '42501', [ids.USUARIO_B]);
    await esperaErro(`insert into permissao_usuario (usuario_id, permissao) values ($1::uuid, 'Crm.Lead')`, '23514', [ids.MEMBRO]);
    await esperaErro(`insert into permissao_usuario (usuario_id, permissao) values ($1::uuid, 'crm.lead.apagar')`, '23505', [ids.MEMBRO]); // uma linha por pessoa e permissão
    espera((await n(`select count(*) as n from permissao_usuario`)) === 1, 'admin vê a linha');
    await voltar();

    await como(ids.MEMBRO);
    await esperaErro(`insert into permissao_usuario (usuario_id, permissao) values ($1::uuid, 'crm.funil.gerenciar')`, '42501', [ids.MEMBRO]);
    espera((await n(`select count(*) as n from permissao_usuario`)) === 1, 'membro lê as suas');
    espera((await linhasAfetadas(`update permissao_usuario set concedida = false where usuario_id = $1::uuid`, [ids.MEMBRO])) === 0, 'membro não altera');
    await voltar();

    await como(ids.USUARIO_B);
    espera((await n(`select count(*) as n from permissao_usuario`)) === 0, 'empresa B não vê');
    await voltar();
  });

  await cenario('A3. fn_pode: membro sem concessão não apaga lead (0 linhas) nem cria funil (42501); com a concessão apaga e cria; concedida=false não libera; admin sempre pode', async () => {
    await db.query(`delete from permissao_usuario where usuario_id = $1::uuid`, [ids.MEMBRO]);
    const etapa = await um(`select e.id from etapa e join funil f on f.id = e.funil_id where f.empresa_id = $1::uuid and f.padrao and e.nome = 'Novo'`, [ids.EMPRESA]);
    const lead = await um(`insert into lead (empresa_id, nome, etapa_id) values ($1::uuid, 'Lead da 0009', $2::uuid) returning id`, [ids.EMPRESA, etapa.id]);

    await como(ids.MEMBRO);
    espera((await um(`select fn_pode('crm.lead.apagar') as v`)).v === false, 'sem concessão, fn_pode é falso');
    espera((await linhasAfetadas(`delete from lead where id = $1::uuid`, [lead.id])) === 0, 'membro sem concessão não apaga');
    await esperaErro(`insert into funil (nome) values ('Funil do membro')`, '42501');
    await voltar();

    await db.query(`insert into permissao_usuario (empresa_id, usuario_id, permissao, concedida) values ($1::uuid, $2::uuid, 'crm.funil.gerenciar', false)`, [ids.EMPRESA, ids.MEMBRO]);
    await db.query(`insert into permissao_usuario (empresa_id, usuario_id, permissao, concedida) values ($1::uuid, $2::uuid, 'crm.lead.apagar', true)`, [ids.EMPRESA, ids.MEMBRO]);
    await como(ids.MEMBRO);
    espera((await um(`select fn_pode('crm.lead.apagar') as v`)).v === true, 'com concessão, fn_pode é verdadeiro');
    espera((await um(`select fn_pode('crm.funil.gerenciar') as v`)).v === false, 'concedida=false não libera');
    await esperaErro(`insert into funil (nome) values ('Funil do membro')`, '42501');
    espera((await linhasAfetadas(`delete from lead where id = $1::uuid`, [lead.id])) === 1, 'membro com concessão apaga');
    await voltar();

    await como(ids.ADMIN);
    espera((await um(`select fn_pode('qualquer.coisa') as v`)).v === true, 'admin sempre pode');
    await voltar();
    await db.query(`delete from permissao_usuario where usuario_id = $1::uuid`, [ids.MEMBRO]);
    espera((await n(`select count(*) as n from lead where empresa_id = $1::uuid`, [ids.EMPRESA])) === 8, 'os 8 leads do seed continuam');
  });

  await cenario('A4. acesso_log: o gatilho em usuario.ultimo_login_em registra um login (o mesmo valor não repete); admin lê; membro e empresa B não; a limpeza de 90 dias é só do servidor', async () => {
    const antes = await n(`select count(*) as n from acesso_log where usuario_id = $1::uuid`, [ids.MEMBRO]);
    await db.query(`update usuario set ultimo_login_em = '2026-12-01T12:00:00Z' where id = $1::uuid`, [ids.MEMBRO]);
    await db.query(`update usuario set ultimo_login_em = '2026-12-01T12:00:00Z' where id = $1::uuid`, [ids.MEMBRO]); // igual: não registra
    await db.query(`update usuario set ultimo_login_em = '2026-12-02T09:30:00Z' where id = $1::uuid`, [ids.MEMBRO]);
    const depois = await n(`select count(*) as n from acesso_log where usuario_id = $1::uuid`, [ids.MEMBRO]);
    espera(depois - antes === 2, `devia registrar 2 logins, registrou ${depois - antes}`);
    const ultimo = await um(`select empresa_id, em from acesso_log where usuario_id = $1::uuid order by em desc limit 1`, [ids.MEMBRO]);
    espera(ultimo.empresa_id === ids.EMPRESA && new Date(ultimo.em).toISOString() === '2026-12-02T09:30:00.000Z', `último acesso: ${JSON.stringify(ultimo)}`);

    await como(ids.ADMIN);
    espera((await n(`select count(*) as n from acesso_log`)) >= 2, 'admin lê o log');
    await esperaErro(`insert into acesso_log (empresa_id, usuario_id) values ($1::uuid, $2::uuid)`, '42501', [ids.EMPRESA, ids.ADMIN]); // ninguém escreve à mão
    await voltar();
    await como(ids.MEMBRO);
    espera((await n(`select count(*) as n from acesso_log`)) === 0, 'membro não lê');
    await esperaErro(`select admin_limpar_acesso_log()`, '42501');
    await voltar();
    await como(ids.USUARIO_B);
    espera((await n(`select count(*) as n from acesso_log`)) === 0, 'empresa B não vê');
    await voltar();

    await db.query(`insert into acesso_log (empresa_id, usuario_id, em) values ($1::uuid, $2::uuid, now() - interval '100 days')`, [ids.EMPRESA, ids.MEMBRO]);
    const apagados = (await um(`select admin_limpar_acesso_log() as n`)).n;
    espera(Number(apagados) === 1, `a limpeza devia apagar 1 (apagou ${apagados})`);
    espera((await n(`select count(*) as n from acesso_log where em < now() - interval '90 days'`)) === 0, 'nada com mais de 90 dias');
  });

  await cenario('A5. metricas_do_sistema: admin recebe pessoas, acessos por dia, uso dos módulos e as listas, só da empresa dele; membro é 42501; período invertido é 22023', async () => {
    await como(ids.ADMIN);
    const m = (await um(`select metricas_do_sistema('2026-11-10T00:00:00Z', '2026-12-10T00:00:00Z') as m`)).m;
    espera(m && typeof m === 'object', 'devia vir um jsonb');
    espera(Number(m.usuarios.total) >= 2 && Number(m.usuarios.admins) >= 1 && Number(m.usuarios.membros) >= 1, `usuarios: ${JSON.stringify(m.usuarios)}`);
    espera(Number(m.acessos.total) >= 2 && Array.isArray(m.acessos.por_dia) && m.acessos.por_dia.some((d) => d.dia === '2026-12-02' && Number(d.n) >= 1), `acessos: ${JSON.stringify(m.acessos)}`);
    espera(Number(m.crm.abertos) >= 1 && Number(m.crm.leads_criados) >= 0, `crm: ${JSON.stringify(m.crm)}`);
    for (const chave of ['agenda', 'atividades', 'automacoes', 'assinaturas']) espera(m[chave] && typeof m[chave] === 'object', `falta ${chave}`);
    espera(Array.isArray(m.inativos) && Array.isArray(m.ultimos_acessos) && m.ultimos_acessos.length >= 1, `listas: ${JSON.stringify({ i: m.inativos, u: m.ultimos_acessos })}`);
    espera(m.ultimos_acessos.every((a) => a.nome && a.em), 'cada acesso tem nome e hora');
    await esperaErro(`select metricas_do_sistema('2026-12-10T00:00:00Z', '2026-11-10T00:00:00Z')`, '22023');
    await voltar();

    await como(ids.MEMBRO);
    await esperaErro(`select metricas_do_sistema('2026-11-10T00:00:00Z', '2026-12-10T00:00:00Z')`, '42501');
    await voltar();

    await como(ids.USUARIO_B);
    const b = (await um(`select metricas_do_sistema('2026-11-10T00:00:00Z', '2026-12-10T00:00:00Z') as m`)).m;
    espera(Number(b.usuarios.total) === 1 && Number(b.acessos.total) === 0, `a empresa B só vê a si: ${JSON.stringify({ u: b.usuarios, a: b.acessos })}`);
    await voltar();
  });

  await cenario('A6. editar_usuario: admin muda o nome de alguém da empresa; membro não (42501); outra empresa é P0002; nome curto é 23514', async () => {
    const original = (await um(`select nome from usuario where id = $1::uuid`, [ids.MEMBRO])).nome;
    await como(ids.ADMIN);
    await db.query(`select editar_usuario($1::uuid, '  Nome Novo  ')`, [ids.MEMBRO]);
    espera((await um(`select nome from usuario where id = $1::uuid`, [ids.MEMBRO])).nome === 'Nome Novo', 'nome trocado e aparado');
    await esperaErro(`select editar_usuario($1::uuid, 'Bia')`, 'P0002', [ids.USUARIO_B]);
    await esperaErro(`select editar_usuario($1::uuid, 'A')`, '23514', [ids.MEMBRO]);
    await voltar();
    await como(ids.MEMBRO);
    await esperaErro(`select editar_usuario($1::uuid, 'Hacker')`, '42501', [ids.ADMIN]);
    await voltar();
    await db.query(`update usuario set nome = $2 where id = $1::uuid`, [ids.MEMBRO, original]); // fixture: volta
  });
}
