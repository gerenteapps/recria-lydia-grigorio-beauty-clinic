// cenarios/atividades.mjs · Testes do banco do módulo Atividades (0004_atividades.sql) no PGlite.
// Carregado por supabase/testes/rodar.mjs (frente 8) por glob, DEPOIS das migrations e do seed.
// Contrato: `export default async function (t)` — mesma caixa de ferramentas descrita em
// cenarios/agenda.mjs, de onde vêm as fixtures (duas empresas, três usuários).

import { ADMIN_A, ADMIN_B, EMPRESA_A, EMPRESA_B, MEMBRO_A, fixtures } from './agenda.mjs';

const EXECUCAO = 'e0000000-0000-4000-8000-0000000000e1';

export default async function cenarios(t) {
  const { q, um, n, espera, esperaErro, como, voltar, cenario, linhasAfetadas } = t;
  await fixtures(t);

  await cenario('atividades 1. Admin A cria tarefa: defaults (pendente, prioridade 3, manual) e empresa_id/criado_por dos defaults', async () => {
    await como(ADMIN_A);
    const a = await um(`insert into atividade (titulo, vence_em) values ('Ligar para o lead', $1::timestamptz) returning *`, ['2026-06-10T21:00:00Z']);
    espera(a.empresa_id === EMPRESA_A && a.criado_por === ADMIN_A, 'empresa_id/criado_por não vieram dos defaults');
    espera(a.status === 'pendente' && a.prioridade === 3 && a.origem === 'manual', 'defaults errados');
    espera(a.concluida_em === null && a.concluida_por === null, 'concluida_* deviam ser nulos');
  });

  await cenario('atividades 2. concluir_atividade é idempotente: a 2ª chamada mantém concluida_em/concluida_por da 1ª', async () => {
    await como(MEMBRO_A);
    const id = (await um(`select id from atividade where titulo = 'Ligar para o lead'`)).id;
    const r1 = await um(`select * from concluir_atividade($1::uuid)`, [id]);
    espera(r1.status === 'feita' && r1.concluida_em !== null && r1.concluida_por === MEMBRO_A, 'concluir não carimbou');
    await q(`update atividade set titulo = titulo where id = $1::uuid`, [id]);
    const r2 = await um(`select * from concluir_atividade($1::uuid)`, [id]);
    espera(String(r2.concluida_em) === String(r1.concluida_em) && r2.concluida_por === MEMBRO_A, 'a 2ª conclusão mudou o carimbo');
    espera((await n(`select count(*) as n from atividade where status = 'feita'`)) === 1, 'devia haver 1 feita');
  });

  await cenario('atividades 3. reabrir_atividade volta a pendente e limpa concluida_*; adiar_atividade troca o prazo (só pendente)', async () => {
    await como(MEMBRO_A);
    const id = (await um(`select id from atividade where titulo = 'Ligar para o lead'`)).id;
    await esperaErro(`select * from adiar_atividade($1::uuid, $2::timestamptz)`, 'P0002', [id, '2026-06-12T21:00:00Z']);
    const r = await um(`select * from reabrir_atividade($1::uuid)`, [id]);
    espera(r.status === 'pendente' && r.concluida_em === null && r.concluida_por === null, 'reabrir não limpou');
    const a = await um(`select * from adiar_atividade($1::uuid, $2::timestamptz)`, [id, '2026-06-12T21:00:00Z']);
    espera(new Date(a.vence_em).toISOString() === '2026-06-12T21:00:00.000Z', `vence_em veio ${a.vence_em}`);
    // reabrir de novo (já pendente) não falha
    await q(`select * from reabrir_atividade($1::uuid)`, [id]);
  });

  await cenario('atividades 4. Update direto de status também carimba e limpa (trigger); cancelada não conclui', async () => {
    await como(ADMIN_A);
    const a = await um(`insert into atividade (titulo) values ('Enviar proposta') returning id`);
    await q(`update atividade set status = 'feita' where id = $1::uuid`, [a.id]);
    const f = await um(`select concluida_em, concluida_por from atividade where id = $1::uuid`, [a.id]);
    espera(f.concluida_em !== null && f.concluida_por === ADMIN_A, 'update direto não carimbou');
    await q(`update atividade set status = 'pendente' where id = $1::uuid`, [a.id]);
    const p = await um(`select concluida_em, concluida_por from atividade where id = $1::uuid`, [a.id]);
    espera(p.concluida_em === null && p.concluida_por === null, 'voltar a pendente não limpou');
    await q(`update atividade set status = 'cancelada' where id = $1::uuid`, [a.id]);
    await esperaErro(`select * from concluir_atividade($1::uuid)`, 'P0002', [a.id]);
    const c = await um(`select * from reabrir_atividade($1::uuid)`, [a.id]);
    espera(c.status === 'pendente', 'reabrir de cancelada devia voltar a pendente');
  });

  await cenario('atividades 5. Índice único parcial: automação repete o passo → 23505; passo novo passa; manuais ficam fora', async () => {
    await voltar(); // como a automação (servidor, chave secreta): sem sessão, empresa_id explícito
    await q(
      `insert into atividade (empresa_id, titulo, origem, automacao_execucao_id, automacao_passo, responsavel_id) values ($1::uuid, 'Tarefa da automação', 'automacao', $2::uuid, 1, $3::uuid)`,
      [EMPRESA_A, EXECUCAO, MEMBRO_A],
    );
    const e = await esperaErro(
      `insert into atividade (empresa_id, titulo, origem, automacao_execucao_id, automacao_passo) values ($1::uuid, 'Repetida', 'automacao', $2::uuid, 1)`,
      '23505',
      [EMPRESA_A, EXECUCAO],
    );
    espera(/atividade_automacao_passo_unico/.test(e.message), `o 23505 devia vir do índice parcial; veio "${e.message}"`);
    await q(
      `insert into atividade (empresa_id, titulo, origem, automacao_execucao_id, automacao_passo) values ($1::uuid, 'Passo 2', 'automacao', $2::uuid, 2)`,
      [EMPRESA_A, EXECUCAO],
    );
    // Manuais (nulos) não entram no índice: várias convivem
    await q(`insert into atividade (empresa_id, titulo) values ($1::uuid, 'Manual 1'), ($1::uuid, 'Manual 2')`, [EMPRESA_A]);
    espera((await n(`select count(*) as n from atividade where automacao_execucao_id is null`)) >= 4, 'manuais deviam coexistir');
    // Origem e ids andam juntos
    await esperaErro(`insert into atividade (empresa_id, titulo, origem) values ($1::uuid, 'Sem execução', 'automacao')`, '23514', [EMPRESA_A]);
    await esperaErro(`insert into atividade (empresa_id, titulo, automacao_execucao_id, automacao_passo) values ($1::uuid, 'Manual com ids', $2::uuid, 9)`, '23514', [EMPRESA_A, EXECUCAO]);
    await esperaErro(`insert into atividade (empresa_id, titulo, prioridade) values ($1::uuid, 'Prioridade 5', 5)`, '23514', [EMPRESA_A]);
  });

  await cenario('atividades 6. RLS entre empresas: B não vê, não conclui (P0002) nem grava em A; anon nada', async () => {
    await como(ADMIN_B);
    espera((await n(`select count(*) as n from atividade`)) === 0, 'B vê atividades de A');
    const id = (await (async () => { await voltar(); const r = await um(`select id from atividade where titulo = 'Ligar para o lead'`); await como(ADMIN_B); return r.id; })());
    await esperaErro(`select * from concluir_atividade($1::uuid)`, 'P0002', [id]);
    await esperaErro(`insert into atividade (empresa_id, titulo) values ($1::uuid, 'Invasora')`, '42501', [EMPRESA_A]);
    const b = await um(`insert into atividade (titulo) values ('De B') returning empresa_id`);
    espera(b.empresa_id === EMPRESA_B, 'tarefa de B caiu em outra empresa');
    await como(MEMBRO_A);
    espera((await n(`select count(*) as n from atividade where titulo = 'De B'`)) === 0, 'A vê tarefa de B');
    espera((await n(`select count(*) as n from atividade where titulo = 'Tarefa da automação'`)) === 1, 'membro A devia ver a tarefa que a automação criou para ele');
    await como(null, 'anon');
    await esperaErro(`select count(*) from atividade`, '42501');
    await esperaErro(`select * from concluir_atividade($1::uuid)`, '42501', [id]);
  });

  await cenario('atividades 7. Colunas de sistema sem update (concluida_em, origem, empresa_id → 42501); sem delete; atualizado_em carimba', async () => {
    await como(MEMBRO_A);
    const id = (await um(`select id from atividade where titulo = 'Ligar para o lead'`)).id;
    await esperaErro(`update atividade set concluida_em = now() where id = $1::uuid`, '42501', [id]);
    await esperaErro(`update atividade set origem = 'automacao' where id = $1::uuid`, '42501', [id]);
    await esperaErro(`update atividade set empresa_id = $2::uuid where id = $1::uuid`, '42501', [id, EMPRESA_B]);
    await esperaErro(`delete from atividade where id = $1::uuid`, '42501', [id]);
    espera((await linhasAfetadas(`update atividade set prioridade = 1, responsavel_id = $2::uuid where id = $1::uuid`, [id, ADMIN_A])) === 1, 'membro não editou prioridade/responsável');
    const a = await um(`select atualizado_em > criado_em as tocou from atividade where id = $1::uuid`, [id]);
    espera(a.tocou === true, 'atualizado_em não foi carimbado');
  });
}
