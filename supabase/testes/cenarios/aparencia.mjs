// cenarios/aparencia.mjs · 0011_aparencia: a linha única da aparência ao vivo (T10). Todo mundo lê (até
// anon: a tela de entrar pinta com ela); ninguém do app grava, muda ou apaga; só uma linha; as regras.
// Usa ids.ADMIN / ids.MEMBRO deixados por base.mjs.
export default async function cenariosDaAparencia({ q, um, n, espera, esperaErro, como, voltar, cenario, ids }) {
  await cenario('A1. a chave de serviço grava a linha única; uma segunda não entra; os objetos são obrigatórios', async () => {
    await voltar();
    await q(`delete from aparencia`);
    await q(`insert into aparencia (variaveis_claro, variaveis_escuro, tema_padrao) values ('{"--primario":"#1d4ed8","--raio":"12px"}'::jsonb, '{"--fundo":"#080b09"}'::jsonb, 'claro')`);
    await esperaErro(`insert into aparencia (id) values (true)`, '23505');
    await esperaErro(`insert into aparencia (id) values (false)`, '23514');
    await esperaErro(`update aparencia set variaveis_claro = '[]'::jsonb`, '23514');
    await esperaErro(`update aparencia set tema_padrao = 'roxo'`, '23514');
    espera((await n(`select count(*)::int as n from aparencia`)) === 1, 'devia ficar uma linha só');
  });

  await cenario('A2. admin, membro e anon leem; ninguém do app grava, muda ou apaga', async () => {
    for (const [quem, papel] of [[ids.ADMIN, 'authenticated'], [ids.MEMBRO, 'authenticated'], [null, 'anon']]) {
      await como(quem, papel);
      const r = await um(`select variaveis_claro->>'--primario' as p from aparencia`);
      espera(r.p === '#1d4ed8', `leitura de ${papel} ${quem ?? ''}: ${JSON.stringify(r)}`);
      await esperaErro(`insert into aparencia (id) values (true)`, '42501');
      await esperaErro(`update aparencia set tema_padrao = 'escuro'`, '42501');
      await esperaErro(`delete from aparencia`, '42501');
      await voltar();
    }
    await q(`delete from aparencia`);
  });
}
