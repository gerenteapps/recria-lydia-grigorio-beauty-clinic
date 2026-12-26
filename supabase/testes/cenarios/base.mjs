// cenarios/base.mjs · 0001_base + 0008: entrada só por convite, papéis, RLS entre empresas, notificação.
// Deixa em ctx.ids: ADMIN (dono da empresa demo, entrou pelo convite de admin), MEMBRO (entrou por
// convite), EMPRESA_B, USUARIO_B.
// O gatilho de entrada (0008) é ADIADO: roda no COMMIT. Um INSERT em autocommit já devolve o erro
// dele; numa transação aberta o erro vem no COMMIT (ou na hora, com `set constraints all immediate`).
export default async function cenariosDaBase({ db, q, um, n, linhasAfetadas, espera, esperaErro, como, voltar, cenario, ids }) {
  ids.ADMIN = '00000000-0000-0000-0000-0000000000a1';
  ids.MEMBRO = '00000000-0000-0000-0000-0000000000a2';
  ids.SEM_CONVITE = '00000000-0000-0000-0000-0000000000a3';
  ids.EMPRESA_B = '00000000-0000-0000-0000-00000000e002';
  ids.USUARIO_B = '00000000-0000-0000-0000-0000000000b1';

  // auth.users como o GoTrue grava: app_metadata com provider/providers (+ o que a chave secreta pedir)
  const INSERIR = `insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values ($1::uuid, $2, $3::jsonb, $4::jsonb)`;
  const linha = (id, email, app = {}, usuario = {}) => [id, email, JSON.stringify({ provider: 'email', providers: ['email'], ...app }), JSON.stringify(usuario)];
  // Convite gravado como a publicação e o scripts/convite-do-dono.mjs gravam (chave secreta, sem sessão)
  const convite = async ({ email, papel = 'membro', expira = null, cancelado = false }) =>
    (await um(
      `insert into convite (empresa_id, email, papel, token_hash, expira_em, cancelado_em)
       values ($1::uuid, $2, $3::papel_usuario, encode(gen_random_bytes(32), 'hex'), coalesce($4::timestamptz, now() + interval '7 days'), case when $5::boolean then now() end)
       returning id`,
      [ids.EMPRESA, email, papel, expira, cancelado],
    )).id;
  const situacao = async (id) => um(`select aceito_em, aceito_por, cancelado_em from convite where id = $1::uuid`, [id]);

  await cenario('1. seed: empresa demo sem dono, funil Comercial com 5 etapas (Novo…Perdido) via fn_semear_empresa, 8 leads', async () => {
    const e = await um(`select nome, slug, dono_id from empresa where id = $1::uuid`, [ids.EMPRESA]);
    espera(e && e.nome === 'Clínica Bem Viver' && e.slug === 'clinica-bem-viver' && e.dono_id === null, `empresa do seed: ${JSON.stringify(e)}`);
    const etapas = await q(`select e.nome, e.tipo, e.posicao from etapa e join funil f on f.id = e.funil_id where f.empresa_id = $1::uuid and f.padrao order by e.posicao`, [ids.EMPRESA]);
    espera(etapas.map((x) => x.nome).join(',') === 'Novo,Contato,Proposta,Ganho,Perdido', `etapas: ${etapas.map((x) => x.nome).join(',')}`);
    espera(etapas[3].tipo === 'ganho' && etapas[4].tipo === 'perdido' && etapas[0].tipo === 'normal', 'tipos das etapas');
    espera((await n(`select count(*) as n from lead where empresa_id = $1::uuid`, [ids.EMPRESA])) === 8, 'devia haver 8 leads');
    espera((await n(`select count(*) as n from usuario`)) === 0, 'o seed não cria usuário');
  });

  await cenario('2. sem convite_id ninguém entra (P0001): nem o 1º do sistema com a empresa sem dono, nem quem sabe o e-mail de um convite pendente (A2), nem com convite_id no user_metadata', async () => {
    const e = await esperaErro(INSERIR, 'P0001', linha(ids.SEM_CONVITE, 'primeiro@exemplo.com', {}, { nome: 'Primeiro', empresa_nome: 'Tomada' }));
    espera(/cadastro só por convite/.test(e.message), `mensagem: ${e.message}`);
    ids.CONVITE_DONO = await convite({ email: 'Dona@BemViver.com.br', papel: 'admin' });
    await esperaErro(INSERIR, 'P0001', linha(ids.SEM_CONVITE, 'dona@bemviver.com.br')); // A2: o e-mail sozinho não basta
    await esperaErro(INSERIR, 'P0001', linha(ids.SEM_CONVITE, 'dona@bemviver.com.br', {}, { convite_id: ids.CONVITE_DONO })); // user_metadata é do usuário
    espera((await n(`select count(*) as n from auth.users`)) === 0, 'auth.users devia ter voltado atrás');
    espera((await n(`select count(*) as n from usuario`)) === 0, 'nenhum usuario');
    espera((await n(`select count(*) as n from empresa`)) === 1, 'nenhuma empresa nova');
    const c = await situacao(ids.CONVITE_DONO);
    espera(c.aceito_em === null && c.aceito_por === null, 'o convite do dono continua pendente');
    espera((await um(`select dono_id from empresa where id = $1::uuid`, [ids.EMPRESA])).dono_id === null, 'a empresa continua sem dono');
  });

  await cenario('3. o dono entra pelo convite de admin como o GoTrue grava (INSERT sem convite_id + UPDATE do app_metadata, mesma transação): admin, dono, convite aceito; nome cai no e-mail', async () => {
    await db.exec('begin');
    try {
      await db.query(INSERIR, linha(ids.ADMIN, 'dona@bemviver.com.br'));
      await db.query(`update auth.users set raw_app_meta_data = raw_app_meta_data || $2::jsonb where id = $1::uuid`, [ids.ADMIN, JSON.stringify({ convite_id: ids.CONVITE_DONO })]);
      await db.exec('commit');
    } catch (e) {
      await db.exec('rollback').catch(() => {});
      throw e;
    }
    const u = await um(`select nome, papel, empresa_id from usuario where id = $1::uuid`, [ids.ADMIN]);
    espera(u && u.papel === 'admin' && u.empresa_id === ids.EMPRESA && u.nome === 'dona', `admin: ${JSON.stringify(u)}`);
    espera((await um(`select dono_id from empresa where id = $1::uuid`, [ids.EMPRESA])).dono_id === ids.ADMIN, 'dono_id devia ser quem entrou pelo convite de admin');
    const c = await situacao(ids.CONVITE_DONO);
    espera(c.aceito_em && c.aceito_por === ids.ADMIN, `convite do dono: ${JSON.stringify(c)}`);
    espera((await n(`select count(*) as n from empresa`)) === 1, 'não devia criar outra empresa');
  });

  await cenario('4. convite_id que não serve é recusado (P0001) e nada muda: outro e-mail, vencido, cancelado, já aceito, inexistente, malformado', async () => {
    const paraAna = await convite({ email: 'ana@exemplo.com' });
    const vencido = await convite({ email: 'velho@exemplo.com', expira: '2020-01-01T00:00:00Z' });
    const cancelado = await convite({ email: 'cancelado@exemplo.com', cancelado: true });
    const casos = [
      ['outro e-mail', 'intrusa@exemplo.com', paraAna, /convite inválido ou vencido/],
      ['vencido', 'velho@exemplo.com', vencido, /convite inválido ou vencido/],
      ['cancelado', 'cancelado@exemplo.com', cancelado, /convite inválido ou vencido/],
      ['já aceito', 'dona@bemviver.com.br', ids.CONVITE_DONO, /convite inválido ou vencido/],
      ['inexistente', 'ana@exemplo.com', '00000000-0000-0000-0000-00000000dead', /convite inválido ou vencido/],
      ['malformado', 'ana@exemplo.com', 'nao-e-uuid', /cadastro só por convite/],
    ];
    for (const [rotulo, email, conviteId, mensagem] of casos) {
      const e = await esperaErro(INSERIR, 'P0001', linha('00000000-0000-0000-0000-0000000000a5', email, { convite_id: conviteId }));
      espera(mensagem.test(e.message), `${rotulo}: ${e.message}`);
    }
    espera((await n(`select count(*) as n from auth.users`)) === 1, 'só o admin em auth.users');
    espera((await n(`select count(*) as n from usuario`)) === 1, 'só o admin em usuario');
    for (const id of [paraAna, vencido, cancelado]) espera((await situacao(id)).aceito_em === null, 'nenhum convite recusado vira aceito');
    espera((await situacao(ids.CONVITE_DONO)).aceito_por === ids.ADMIN, 'o convite do dono continua do dono');
    await db.query(`delete from convite where id = any($1::uuid[])`, [[paraAna, vencido, cancelado]]);
  });

  await cenario('5. convite: admin cria (empresa_id e criado_por por padrão, e-mail normalizado); membro não cria (RLS); anon nada', async () => {
    await como(ids.ADMIN);
    const c = await um(`insert into convite (email, papel, token_hash) values ($1, 'membro', repeat('a', 64)) returning id, empresa_id, email, criado_por, expira_em > now() + interval '6 days' as prazo`, ['  Membro@BemViver.com.br ']);
    espera(c.empresa_id === ids.EMPRESA && c.criado_por === ids.ADMIN && c.email === 'membro@bemviver.com.br' && c.prazo === true, `convite: ${JSON.stringify(c)}`);
    ids.CONVITE = c.id;
    await esperaErro(`insert into convite (email, papel, token_hash) values ('x@y.com', 'membro', 'zz')`, '23514');
    await voltar();
    await como(null, 'anon');
    await esperaErro(`select * from convite`, '42501');
    await esperaErro(`select * from empresa`, '42501');
    await voltar();
  });

  await cenario('6. convidado entra: vira membro da empresa do convite, convite marcado como aceito, dono_id não muda', async () => {
    await db.query(INSERIR, linha(ids.MEMBRO, 'membro@bemviver.com.br', { convite_id: ids.CONVITE }, { nome: 'Marcos Membro' }));
    const u = await um(`select nome, papel, empresa_id from usuario where id = $1::uuid`, [ids.MEMBRO]);
    espera(u && u.papel === 'membro' && u.empresa_id === ids.EMPRESA && u.nome === 'Marcos Membro', `membro: ${JSON.stringify(u)}`);
    const c = await um(`select aceito_em, aceito_por from convite where id = $1::uuid`, [ids.CONVITE]);
    espera(c.aceito_em && c.aceito_por === ids.MEMBRO, 'convite devia estar aceito');
    espera((await um(`select dono_id from empresa where id = $1::uuid`, [ids.EMPRESA])).dono_id === ids.ADMIN, 'dono continua o admin');
    // o mesmo convite não serve duas vezes
    await esperaErro(INSERIR, 'P0001', linha('00000000-0000-0000-0000-0000000000a4', 'membro@bemviver.com.br', { convite_id: ids.CONVITE }));
  });

  await cenario('6a. 2º admin por convite numa empresa que já tem dono: entra como admin e o dono não muda (em transação, desfeita)', async () => {
    const socia = await convite({ email: 'socia@bemviver.com.br', papel: 'admin' });
    await db.exec('begin');
    try {
      await db.exec('set constraints all immediate'); // o gatilho adiado roda já, dentro da transação
      await db.query(INSERIR, linha('00000000-0000-0000-0000-0000000000a6', 'socia@bemviver.com.br', { convite_id: socia }));
      const u = await um(`select papel from usuario where id = '00000000-0000-0000-0000-0000000000a6'`);
      espera(u?.papel === 'admin', `sócia: ${JSON.stringify(u)}`);
      espera((await um(`select dono_id from empresa where id = $1::uuid`, [ids.EMPRESA])).dono_id === ids.ADMIN, 'o dono continua o primeiro admin');
    } finally {
      await db.exec('rollback');
    }
    espera((await n(`select count(*) as n from usuario`)) === 2, 'o rollback devia tirar a sócia');
    await db.query(`delete from convite where id = $1::uuid`, [socia]);
  });

  await cenario('7. papéis: membro não altera papel (42501), nem o nome de outro (0 linhas); edita o próprio nome; fn_eh_admin', async () => {
    await como(ids.MEMBRO);
    await esperaErro(`update usuario set papel = 'admin' where id = $1::uuid`, '42501', [ids.MEMBRO]);
    await esperaErro(`update usuario set ativo = false where id = $1::uuid`, '42501', [ids.ADMIN]);
    espera((await linhasAfetadas(`update usuario set nome = 'Hacker' where id = $1::uuid`, [ids.ADMIN])) === 0, 'membro não devia editar o admin');
    espera((await linhasAfetadas(`update usuario set nome = 'Marcos M.' where id = $1::uuid`, [ids.MEMBRO])) === 1, 'membro edita o próprio nome');
    espera((await um(`select fn_eh_admin() as a`)).a === false, 'membro não é admin');
    espera((await um(`select fn_empresa_atual() as e`)).e === ids.EMPRESA, 'empresa atual do membro');
    espera((await n(`select count(*) as n from usuario`)) === 2, 'membro vê a equipe da empresa');
    await voltar();
    await como(ids.ADMIN);
    espera((await um(`select fn_eh_admin() as a`)).a === true, 'admin é admin');
    await esperaErro(`update usuario set papel = 'admin' where id = $1::uuid`, '42501', [ids.MEMBRO]); // nem o admin edita a coluna direto
    const promovido = await um(`select papel from mudar_papel($1::uuid, 'admin')`, [ids.MEMBRO]);
    espera(promovido.papel === 'admin', 'RPC mudar_papel devia promover');
    const rebaixado = await um(`select papel from mudar_papel($1::uuid, 'membro')`, [ids.MEMBRO]);
    espera(rebaixado.papel === 'membro', 'RPC mudar_papel devia rebaixar');
    await esperaErro(`select mudar_papel($1::uuid, 'membro')`, 'P0001', [ids.ADMIN]); // último admin
    await esperaErro(`select ativar_usuario($1::uuid, false)`, 'P0001', [ids.ADMIN]); // a si mesmo
    espera((await um(`select ativo from ativar_usuario($1::uuid, false)`, [ids.MEMBRO])).ativo === false, 'desativar membro');
    await voltar();
    await como(ids.MEMBRO);
    espera((await um(`select fn_empresa_atual() as e`)).e === null, 'desativado não tem empresa atual');
    espera((await n(`select count(*) as n from lead`)) === 0, 'desativado não vê nada');
    await esperaErro(`select mudar_papel($1::uuid, 'admin')`, '42501', [ids.MEMBRO]);
    await voltar();
    await como(ids.ADMIN);
    espera((await um(`select ativo from ativar_usuario($1::uuid, true)`, [ids.MEMBRO])).ativo === true, 'reativar membro');
    await voltar();
  });

  await cenario('8. RLS entre empresas: outra empresa (B) não vê nem toca leads, usuários, funil ou convites da demo; empresa_id padrão no insert', async () => {
    await db.query(`insert into empresa (id, nome, slug) values ($1::uuid, 'Empresa B', 'empresa-b')`, [ids.EMPRESA_B]);
    await db.query(`select fn_semear_empresa($1::uuid)`, [ids.EMPRESA_B]);
    await esperaErro(`insert into auth.users (id, email) values ($1::uuid, 'b@empresa-b.com')`, 'P0001', [ids.USUARIO_B]); // sem convite o gatilho recusa
    await db.exec(`set session_replication_role = replica`); // fixture: grava direto, sem o gatilho
    try {
      await db.query(`insert into auth.users (id, email) values ($1::uuid, 'b@empresa-b.com')`, [ids.USUARIO_B]);
    } finally {
      await db.exec(`set session_replication_role = origin`);
    }
    await db.query(`insert into usuario (id, empresa_id, nome, email, papel) values ($1::uuid, $2::uuid, 'Bia B', 'b@empresa-b.com', 'admin')`, [ids.USUARIO_B, ids.EMPRESA_B]);
    await como(ids.USUARIO_B);
    espera((await n(`select count(*) as n from lead`)) === 0, 'B não vê leads da demo');
    espera((await n(`select count(*) as n from usuario`)) === 1, 'B só vê a si');
    espera((await n(`select count(*) as n from empresa`)) === 1, 'B só vê a própria empresa');
    espera((await n(`select count(*) as n from convite`)) === 0, 'B não vê convites da demo');
    espera((await n(`select count(*) as n from etapa`)) === 5, 'B vê as próprias 5 etapas');
    espera((await linhasAfetadas(`update lead set nome = 'x' where id = $1::uuid`, [ids.LEAD[1]])) === 0, 'B não edita lead da demo');
    espera((await linhasAfetadas(`update empresa set nome = 'x' where id = $1::uuid`, [ids.EMPRESA])) === 0, 'B não edita a empresa demo');
    const lead = await um(`insert into lead (nome, etapa_id) values ('Lead da B', (select id from etapa where nome = 'Novo')) returning empresa_id, funil_id`);
    espera(lead.empresa_id === ids.EMPRESA_B, 'empresa_id devia vir de fn_empresa_atual()');
    ids.LEAD_B = (await um(`select id from lead where nome = 'Lead da B'`)).id;
    await esperaErro(`insert into lead (nome, etapa_id, empresa_id) values ('Invasor', (select id from etapa where nome = 'Novo'), $1::uuid)`, '42501', [ids.EMPRESA]);
    await voltar();
    await como(ids.ADMIN);
    espera((await n(`select count(*) as n from lead where id = $1::uuid`, [ids.LEAD_B])) === 0, 'admin da demo não vê o lead da B');
    espera((await n(`select count(*) as n from lead`)) === 8, 'admin da demo vê os 8');
    await voltar();
  });

  await cenario('9. notificação: servidor insere; a pessoa lê só as suas, marca lida (coluna ou RPC); outra pessoa não vê', async () => {
    await db.query(`insert into notificacao (empresa_id, usuario_id, tipo, titulo, corpo, link) values ($1::uuid, $2::uuid, 'teste', 'Olá', 'corpo', '/crm')`, [ids.EMPRESA, ids.ADMIN]);
    await db.query(`insert into notificacao (empresa_id, usuario_id, tipo, titulo) values ($1::uuid, $2::uuid, 'teste', 'Para o membro')`, [ids.EMPRESA, ids.MEMBRO]);
    await esperaErro(`insert into notificacao (empresa_id, usuario_id, tipo, titulo, link) values ($1::uuid, $2::uuid, 'teste', 'x', 'https://fora.com')`, '23514', [ids.EMPRESA, ids.ADMIN]);
    await como(ids.ADMIN);
    const minhas = await q(`select id, titulo, lida_em from notificacao`);
    espera(minhas.length === 1 && minhas[0].titulo === 'Olá', `admin devia ver 1: ${JSON.stringify(minhas)}`);
    await esperaErro(`insert into notificacao (empresa_id, usuario_id, tipo, titulo) values ($1::uuid, $2::uuid, 'x', 'x')`, '42501', [ids.EMPRESA, ids.ADMIN]);
    await esperaErro(`update notificacao set titulo = 'x' where id = $1`, '42501', [minhas[0].id]);
    espera((await linhasAfetadas(`update notificacao set lida_em = now() where id = $1`, [minhas[0].id])) === 1, 'marcar lida pela coluna');
    await voltar();
    await como(ids.MEMBRO);
    espera((await um(`select marcar_notificacoes_lidas() as n`)).n === 1, 'RPC marca 1 do membro');
    espera((await um(`select marcar_notificacoes_lidas() as n`)).n === 0, 'segunda chamada não marca nada');
    await voltar();
  });

  await cenario('10. e-mail do auth sincroniza com usuario; apagar auth.users apaga usuario e cascata', async () => {
    await db.query(`update auth.users set email = 'dona.nova@bemviver.com.br', last_sign_in_at = now() where id = $1::uuid`, [ids.ADMIN]);
    const u = await um(`select email, ultimo_login_em from usuario where id = $1::uuid`, [ids.ADMIN]);
    espera(u.email === 'dona.nova@bemviver.com.br' && u.ultimo_login_em, `sincronizado: ${JSON.stringify(u)}`);
    await db.exec('begin');
    try {
      await db.query(`delete from auth.users where id = $1::uuid`, [ids.ADMIN]);
      espera((await n(`select count(*) as n from usuario where id = $1::uuid`, [ids.ADMIN])) === 0, 'usuario devia cair em cascata');
      espera((await um(`select dono_id from empresa where id = $1::uuid`, [ids.EMPRESA])).dono_id === null, 'dono_id devia virar null');
    } finally {
      await db.exec('rollback');
    }
  });
}
