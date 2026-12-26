// cenarios/agenda.mjs · Testes do banco do módulo Agenda (0003_agenda.sql) no PGlite.
// Carregado por supabase/testes/rodar.mjs (frente 8) por glob, DEPOIS das migrations e do seed.
// Contrato: `export default async function (t)` com a caixa de ferramentas do runner:
//   t.db (PGlite) · t.q(sql, params) → linhas · t.um → 1ª linha · t.n → Number(.n)
//   t.linhasAfetadas · t.espera(cond, msg) · t.esperaErro(sql, sqlstate, params) → erro
//   t.como(sub, role = 'authenticated') · t.voltar() · t.cenario(nome, fn)
//
// Fixtures: duas empresas (A com admin e membro, B com admin). As linhas de auth.users,
// empresa e usuario entram com session_replication_role = replica para não disparar o
// gatilho de cadastro da 0001 (que exigiria convite) — só aqui, só no teste.

export const EMPRESA_A = 'a0000000-0000-4000-8000-00000000000a';
export const EMPRESA_B = 'b0000000-0000-4000-8000-00000000000b';
export const ADMIN_A   = 'a0000000-0000-4000-8000-0000000000a1';
export const MEMBRO_A  = 'a0000000-0000-4000-8000-0000000000a2';
export const ADMIN_B   = 'b0000000-0000-4000-8000-0000000000b1';

/** Cria (uma vez) as duas empresas de teste e seus usuários. Idempotente. */
export async function fixtures(t) {
  await t.voltar();
  await t.db.exec(`set session_replication_role = replica`);
  try {
    await t.db.query(
      `insert into auth.users (id, email) values ($1::uuid, $2), ($3::uuid, $4), ($5::uuid, $6) on conflict (id) do nothing`,
      [ADMIN_A, 'admin-a@teste.local', MEMBRO_A, 'membro-a@teste.local', ADMIN_B, 'admin-b@teste.local'],
    );
    await t.db.query(
      `insert into empresa (id, nome, slug, dono_id) values ($1::uuid, 'Empresa A', 'empresa-a-teste', $2::uuid), ($3::uuid, 'Empresa B', 'empresa-b-teste', $4::uuid) on conflict (id) do nothing`,
      [EMPRESA_A, ADMIN_A, EMPRESA_B, ADMIN_B],
    );
    await t.db.query(
      `insert into usuario (id, empresa_id, nome, email, papel) values
         ($1::uuid, $2::uuid, 'Admin A', 'admin-a@teste.local', 'admin'),
         ($3::uuid, $2::uuid, 'Membro A', 'membro-a@teste.local', 'membro'),
         ($4::uuid, $5::uuid, 'Admin B', 'admin-b@teste.local', 'admin')
       on conflict (id) do nothing`,
      [ADMIN_A, EMPRESA_A, MEMBRO_A, ADMIN_B, EMPRESA_B],
    );
  } finally {
    await t.db.exec(`set session_replication_role = origin`);
  }
}

// Horários num dia útil fixo (quarta, 10/06/2026) em UTC; -03:00 em São Paulo
const H = (hh, mm = 0) => `2026-06-10T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00Z`;

export default async function cenarios(t) {
  const { q, um, n, espera, esperaErro, como, voltar, cenario, linhasAfetadas } = t;
  await fixtures(t);

  await cenario('agenda 1. fn_semear_regra_agenda cria a regra padrão da empresa uma vez só (seg–sex 08:00–18:00, 60 min)', async () => {
    await voltar();
    await q(`select fn_semear_regra_agenda($1::uuid)`, [EMPRESA_A]);
    await q(`select fn_semear_regra_agenda($1::uuid)`, [EMPRESA_A]);
    espera((await n(`select count(*) as n from regra_agenda where empresa_id = $1::uuid and responsavel_id is null`, [EMPRESA_A])) === 1, 'devia haver exatamente 1 regra da empresa A');
    const r = await um(`select dias_semana, hora_inicio::text as hi, hora_fim::text as hf, duracao_padrao_min, intervalo_min, aviso_minimo_min, fuso from regra_agenda where empresa_id = $1::uuid and responsavel_id is null`, [EMPRESA_A]);
    espera(String(r.dias_semana) === '1,2,3,4,5', `dias_semana veio ${r.dias_semana}`);
    espera(r.hi === '08:00:00' && r.hf === '18:00:00', `horas vieram ${r.hi}–${r.hf}`);
    espera(r.duracao_padrao_min === 60 && r.intervalo_min === 0 && r.aviso_minimo_min === 60, 'padrões de duração/intervalo/aviso errados');
    espera(r.fuso === 'America/Sao_Paulo', `fuso veio ${r.fuso}`);
  });

  await cenario('agenda 2. Admin A cria compromisso: empresa_id e criado_por vêm dos defaults; a regra é visível pela RLS', async () => {
    await como(ADMIN_A);
    espera((await n(`select count(*) as n from regra_agenda`)) === 1, 'admin A devia ver 1 regra');
    const c = await um(
      `insert into compromisso (titulo, inicio_em, fim_em, responsavel_id) values ('Reunião 1', $1::timestamptz, $2::timestamptz, $3::uuid) returning empresa_id, criado_por, status, forcado`,
      [H(13), H(14), ADMIN_A],
    );
    espera(c.empresa_id === EMPRESA_A, 'empresa_id não veio de fn_empresa_atual()');
    espera(c.criado_por === ADMIN_A, 'criado_por não veio de auth.uid()');
    espera(c.status === 'agendado' && c.forcado === false, 'status/forcado padrão errados');
  });

  await cenario('agenda 3. Sobreposição com o mesmo responsável é recusada com SQLSTATE 23P01 e mensagem "conflita com"', async () => {
    await como(MEMBRO_A);
    const e = await esperaErro(
      `insert into compromisso (titulo, inicio_em, fim_em, responsavel_id) values ('Reunião 2', $1::timestamptz, $2::timestamptz, $3::uuid)`,
      '23P01',
      [H(13, 30), H(14, 30), ADMIN_A],
    );
    espera(/conflita com "Reunião 1"/.test(e.message), `mensagem veio "${e.message}"`);
    espera(/10\/06 às 10:00 – 11:00/.test(e.message), `horário na mensagem devia estar no fuso da regra (SP): "${e.message}"`);
    espera((await n(`select count(*) as n from compromisso`)) === 1, 'o conflito não podia ter gravado');
  });

  await cenario('agenda 4. Forçar: membro recebe 42501; admin grava com forcado = true mesmo em cima de outro', async () => {
    await como(MEMBRO_A);
    await esperaErro(
      `insert into compromisso (titulo, inicio_em, fim_em, responsavel_id, forcado) values ('Forçada do membro', $1::timestamptz, $2::timestamptz, $3::uuid, true)`,
      '42501',
      [H(13, 30), H(14, 30), ADMIN_A],
    );
    await como(ADMIN_A);
    const c = await um(
      `insert into compromisso (titulo, inicio_em, fim_em, responsavel_id, forcado) values ('Forçada do admin', $1::timestamptz, $2::timestamptz, $3::uuid, true) returning id, forcado`,
      [H(13, 30), H(14, 30), ADMIN_A],
    );
    espera(c.forcado === true, 'forcado devia ser true');
    espera((await n(`select count(*) as n from compromisso where status <> 'cancelado'`)) === 2, 'devia haver 2 compromissos');
  });

  await cenario('agenda 5. Cancelado não conta: cancelar o que ocupava o horário libera o horário', async () => {
    await como(ADMIN_A);
    await q(`insert into compromisso (titulo, inicio_em, fim_em, responsavel_id) values ('Vai cancelar', $1::timestamptz, $2::timestamptz, $3::uuid)`, [H(17), H(18), ADMIN_A]);
    await esperaErro(`insert into compromisso (titulo, inicio_em, fim_em, responsavel_id) values ('Em cima', $1::timestamptz, $2::timestamptz, $3::uuid)`, '23P01', [H(17), H(18), ADMIN_A]);
    espera((await linhasAfetadas(`update compromisso set status = 'cancelado' where titulo = 'Vai cancelar'`)) === 1, 'não cancelou');
    await q(`insert into compromisso (titulo, inicio_em, fim_em, responsavel_id) values ('Em cima', $1::timestamptz, $2::timestamptz, $3::uuid)`, [H(17), H(18), ADMIN_A]);
    // Voltar o cancelado para agendado agora conflita (o trigger confere no update de status)
    await esperaErro(`update compromisso set status = 'agendado' where titulo = 'Vai cancelar'`, '23P01');
  });

  await cenario('agenda 6. intervalo_min da regra entra na conta: com 15 min de respiro, 10 min de folga conflita e 15 passa', async () => {
    await como(ADMIN_A);
    espera((await linhasAfetadas(`update regra_agenda set intervalo_min = 15 where responsavel_id is null`)) === 1, 'admin não alterou a regra');
    await q(`insert into compromisso (titulo, inicio_em, fim_em, responsavel_id) values ('Base', $1::timestamptz, $2::timestamptz, $3::uuid)`, [H(19), H(20), MEMBRO_A]);
    const e = await esperaErro(`insert into compromisso (titulo, inicio_em, fim_em, responsavel_id) values ('Folga de 10', $1::timestamptz, $2::timestamptz, $3::uuid)`, '23P01', [H(20, 10), H(21), MEMBRO_A]);
    espera(/15 min entre compromissos/.test(e.hint ?? ''), `hint devia citar o intervalo; veio "${e.hint}"`);
    await q(`insert into compromisso (titulo, inicio_em, fim_em, responsavel_id) values ('Folga de 15', $1::timestamptz, $2::timestamptz, $3::uuid)`, [H(20, 15), H(21), MEMBRO_A]);
    await q(`update regra_agenda set intervalo_min = 0 where responsavel_id is null`);
  });

  await cenario('agenda 7. Update exclui a própria linha: mudar título ou esticar o próprio horário não conflita consigo', async () => {
    await como(ADMIN_A);
    espera((await linhasAfetadas(`update compromisso set titulo = 'Base renomeada' where titulo = 'Base'`)) === 1, 'não renomeou');
    espera((await linhasAfetadas(`update compromisso set fim_em = $1::timestamptz where titulo = 'Base renomeada'`, [H(20, 5)])) === 1, 'não esticou o próprio horário');
    const c = await um(`select atualizado_em > criado_em as tocou from compromisso where titulo = 'Base renomeada'`);
    espera(c.tocou === true, 'atualizado_em não foi carimbado');
  });

  await cenario('agenda 8. Responsáveis diferentes não conflitam; sem responsável (empresa inteira) conflita com qualquer um', async () => {
    await como(ADMIN_A);
    await q(`insert into compromisso (titulo, inicio_em, fim_em, responsavel_id) values ('Do admin', $1::timestamptz, $2::timestamptz, $3::uuid)`, [H(12), H(13), ADMIN_A]);
    await q(`insert into compromisso (titulo, inicio_em, fim_em, responsavel_id) values ('Do membro', $1::timestamptz, $2::timestamptz, $3::uuid)`, [H(12), H(13), MEMBRO_A]);
    await esperaErro(`insert into compromisso (titulo, inicio_em, fim_em) values ('Da empresa', $1::timestamptz, $2::timestamptz)`, '23P01', [H(12, 30), H(13, 30)]);
    await q(`insert into compromisso (titulo, inicio_em, fim_em) values ('Da empresa', $1::timestamptz, $2::timestamptz)`, [H(21), H(22)]);
    await esperaErro(`insert into compromisso (titulo, inicio_em, fim_em, responsavel_id) values ('Em cima da empresa', $1::timestamptz, $2::timestamptz, $3::uuid)`, '23P01', [H(21, 30), H(22, 30), MEMBRO_A]);
  });

  await cenario('agenda 9. Status anda (confirmado → realizado); fim antes do início é 23514; anon não lê nada', async () => {
    await como(MEMBRO_A);
    espera((await linhasAfetadas(`update compromisso set status = 'confirmado' where titulo = 'Do membro'`)) === 1, 'não confirmou');
    espera((await linhasAfetadas(`update compromisso set status = 'realizado' where titulo = 'Do membro'`)) === 1, 'não marcou realizado');
    await esperaErro(`update compromisso set status = 'qualquer' where titulo = 'Do membro'`, '23514');
    await esperaErro(`insert into compromisso (titulo, inicio_em, fim_em) values ('Invertido', $1::timestamptz, $2::timestamptz)`, '23514', [H(23), H(22)]);
    await como(null, 'anon');
    await esperaErro(`select count(*) from compromisso`, '42501');
    await esperaErro(`select count(*) from regra_agenda`, '42501');
  });

  await cenario('agenda 10. RLS entre empresas: B não vê, não altera nem grava na empresa A', async () => {
    await como(ADMIN_B);
    espera((await n(`select count(*) as n from compromisso`)) === 0, 'B vê compromissos de A');
    espera((await n(`select count(*) as n from regra_agenda`)) === 0, 'B vê regras de A');
    espera((await linhasAfetadas(`update compromisso set titulo = 'Invasor' where titulo = 'Do admin'`)) === 0, 'B alterou compromisso de A');
    await esperaErro(`insert into compromisso (empresa_id, titulo, inicio_em, fim_em) values ($1::uuid, 'Invasor', $2::timestamptz, $3::timestamptz)`, '42501', [EMPRESA_A, H(9), H(10)]);
    // B sem regra: o trigger usa intervalo 0 e o compromisso entra normalmente
    const c = await um(`insert into compromisso (titulo, inicio_em, fim_em) values ('De B', $1::timestamptz, $2::timestamptz) returning empresa_id`, [H(12), H(13)]);
    espera(c.empresa_id === EMPRESA_B, 'compromisso de B caiu em outra empresa');
    await como(ADMIN_A);
    espera((await n(`select count(*) as n from compromisso where titulo = 'De B'`)) === 0, 'A vê compromisso de B');
  });

  await cenario('agenda 11. Colunas de sistema sem update: lembrete_enviado_em e empresa_id dão 42501 para authenticated', async () => {
    await como(ADMIN_A);
    await esperaErro(`update compromisso set lembrete_enviado_em = now() where titulo = 'Do admin'`, '42501');
    await esperaErro(`update compromisso set empresa_id = $1::uuid where titulo = 'Do admin'`, '42501', [EMPRESA_B]);
    await esperaErro(`delete from compromisso where titulo = 'Do admin'`, '42501');
  });

  await cenario('agenda 12. regra_agenda: membro não cria nem altera (42501); admin cria a do responsável; repetir dá 23505', async () => {
    await como(MEMBRO_A);
    await esperaErro(`insert into regra_agenda (responsavel_id) values ($1::uuid)`, '42501', [MEMBRO_A]);
    espera((await linhasAfetadas(`update regra_agenda set hora_fim = '19:00' where responsavel_id is null`)) === 0, 'membro alterou a regra da empresa');
    await como(ADMIN_A);
    await q(`insert into regra_agenda (responsavel_id, dias_semana, hora_inicio, hora_fim) values ($1::uuid, '{2,4,6}', '09:00', '13:00')`, [MEMBRO_A]);
    await esperaErro(`insert into regra_agenda (responsavel_id) values ($1::uuid)`, '23505', [MEMBRO_A]);
    await esperaErro(`insert into regra_agenda (responsavel_id, dias_semana) values ($1::uuid, '{0,8}')`, '23514', [ADMIN_A]);
    await esperaErro(`insert into regra_agenda (responsavel_id, hora_inicio, hora_fim) values ($1::uuid, '18:00', '08:00')`, '23514', [ADMIN_A]);
    espera((await n(`select count(*) as n from regra_agenda`)) === 2, 'devia haver a regra da empresa + a do membro');
  });

  await cenario('agenda 13. A regra do responsável vence a da empresa no intervalo do trigger', async () => {
    await como(ADMIN_A);
    await q(`update regra_agenda set intervalo_min = 30 where responsavel_id = $1::uuid`, [MEMBRO_A]);
    await q(`insert into compromisso (titulo, inicio_em, fim_em, responsavel_id) values ('Membro cedo', $1::timestamptz, $2::timestamptz, $3::uuid)`, [H(11), H(11, 30), MEMBRO_A]);
    // 20 min de folga: a regra da empresa (0) aceitaria, a do membro (30) recusa
    await esperaErro(`insert into compromisso (titulo, inicio_em, fim_em, responsavel_id) values ('Membro 20 depois', $1::timestamptz, $2::timestamptz, $3::uuid)`, '23P01', [H(11, 50), H(12), MEMBRO_A]);
    // Para o admin (sem regra própria) vale a da empresa: 20 min de folga passam
    await q(`insert into compromisso (titulo, inicio_em, fim_em, responsavel_id) values ('Admin cedo', $1::timestamptz, $2::timestamptz, $3::uuid)`, [H(10), H(10, 30), ADMIN_A]);
    await q(`insert into compromisso (titulo, inicio_em, fim_em, responsavel_id) values ('Admin 20 depois', $1::timestamptz, $2::timestamptz, $3::uuid)`, [H(10, 50), H(11), ADMIN_A]);
    await q(`delete from regra_agenda where responsavel_id = $1::uuid`, [MEMBRO_A]);
  });

  await cenario('agenda 14. B2: B grava na empresa A num horário que conflita → 42501 antes do gatilho de conflito (sem o título nem o horário da agenda de A)', async () => {
    await como(ADMIN_B);
    // 'Admin cedo' (A, 10:00–10:30 UTC) ocupa o horário; sem responsável, conflitaria com ele
    const e = await esperaErro(
      `insert into compromisso (empresa_id, titulo, inicio_em, fim_em) values ($1::uuid, 'Espiã', $2::timestamptz, $3::timestamptz)`,
      '42501',
      [EMPRESA_A, H(10, 5), H(10, 20)],
    );
    espera(!/Admin cedo|conflita|\d{2}:\d{2}/.test(`${e.message} ${e.detail ?? ''} ${e.hint ?? ''}`), `a recusa vazou a agenda de A: "${e.message}"`);
    await como(ADMIN_A);
    espera((await n(`select count(*) as n from compromisso where titulo = 'Espiã'`)) === 0, 'o compromisso de B não podia entrar em A');
  });

  await cenario('agenda 15. B1: fn_semear_regra_agenda com sessão só serve à própria empresa (42501 para a de outra)', async () => {
    await como(ADMIN_B);
    await esperaErro(`select fn_semear_regra_agenda($1::uuid)`, '42501', [EMPRESA_A]);
    await q(`select fn_semear_regra_agenda($1::uuid)`, [EMPRESA_B]);
    espera((await n(`select count(*) as n from regra_agenda`)) === 1, 'B devia ver a própria regra padrão');
    await voltar();
    espera((await n(`select count(*) as n from regra_agenda where empresa_id = $1::uuid and responsavel_id is null`, [EMPRESA_A])) === 1, 'a regra de A não muda');
    await q(`delete from regra_agenda where empresa_id = $1::uuid`, [EMPRESA_B]); // B volta a ficar sem regra
  });
}
