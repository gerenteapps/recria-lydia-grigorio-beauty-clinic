// cenarios/automacoes.mjs · Testes do banco do módulo Automações (0005 e 0007) em PGlite.
//
// Contrato com o runner (supabase/testes/rodar.mjs, frente 8): cada arquivo de cenarios/*.mjs
// exporta `default async function (t)` com
//   t.db        PGlite já com shim + migrations + seed
//   t.cenario   (nome, fn) → registra OK/FALHOU e volta ao papel padrão no fim
//   t.como      (sub, role = 'authenticated') → set role + request.jwt.claims
//   t.voltar    () → reset role e limpa os GUCs
//   t.espera    (cond, msg) · t.esperaErro(sql, sqlstate, params?) · t.q · t.um · t.n
// O cenário cria a própria empresa (ids fixos com prefixo a7...) e não depende do seed.
// Os gatilhos em auth.users (0001) ficam desligados só durante a montagem dos usuários.

const EMPRESA = 'a7000000-0000-4000-8000-00000000e001';
const OUTRA = 'a7000000-0000-4000-8000-00000000e002';
const ADMIN = 'a7000000-0000-4000-8000-0000000000a1';
const MEMBRO = 'a7000000-0000-4000-8000-0000000000a2';
const ADMIN_OUTRA = 'a7000000-0000-4000-8000-0000000000a3';
const FUNIL = 'a7000000-0000-4000-8000-00000000f001';
const NOVO = 'a7000000-0000-4000-8000-000000000e01';
const CONTATO = 'a7000000-0000-4000-8000-000000000e02';
const PROPOSTA = 'a7000000-0000-4000-8000-000000000e03';
const GANHO = 'a7000000-0000-4000-8000-000000000e04';
const LEAD = 'a7000000-0000-4000-8000-00000000d001';
const LEAD2 = 'a7000000-0000-4000-8000-00000000d002';

const definicao = (gatilho, passos = [], opcoes = {}) => ({
  v: 1,
  gatilho,
  condicoes: { op: 'and', items: [] },
  passos,
  opcoes: { intervalo_minimo_min: 0, limite_por_hora: 100, se_ja_estiver: 'ignorar', ...opcoes },
});
const tarefa = { id: 'p1', tipo: 'criar_tarefa', titulo: 'Ligar para {{lead.nome}}', descricao: '', para: { tipo: 'responsavel_do_lead' }, prazo: { quantidade: 1, unidade: 'dias' }, se_falhar: 'parar' };

export const nome = 'automacoes';

export default async function automacoes(t) {
  const { db, cenario, como, voltar, espera, esperaErro, q, um, n } = t;
  const json = (x) => JSON.stringify(x);

  // ── montagem: 2 empresas, 3 usuários, 1 funil com 4 etapas, 2 leads ─────────
  await voltar();
  await db.exec('alter table auth.users disable trigger all');
  try {
    await db.query(`insert into auth.users (id, email) values ($1, 'admin@automacoes.teste'), ($2, 'membro@automacoes.teste'), ($3, 'outra@automacoes.teste') on conflict (id) do nothing`, [ADMIN, MEMBRO, ADMIN_OUTRA]);
  } finally {
    await db.exec('alter table auth.users enable trigger all');
  }
  await db.query(`insert into empresa (id, nome, slug, dono_id) values ($1, 'Clínica Automações', 'clinica-automacoes', $2), ($3, 'Outra Empresa', 'outra-empresa', $4) on conflict (id) do nothing`, [EMPRESA, ADMIN, OUTRA, ADMIN_OUTRA]);
  await db.query(
    `insert into usuario (id, empresa_id, nome, email, papel, ativo) values
       ($1, $4, 'Ana Admin', 'admin@automacoes.teste', 'admin', true),
       ($2, $4, 'Bruno Membro', 'membro@automacoes.teste', 'membro', true),
       ($3, $5, 'Carla Outra', 'outra@automacoes.teste', 'admin', true)
     on conflict (id) do update set empresa_id = excluded.empresa_id, papel = excluded.papel`,
    [ADMIN, MEMBRO, ADMIN_OUTRA, EMPRESA, OUTRA],
  );
  await db.query(`insert into funil (id, empresa_id, nome, cor, padrao, posicao) values ($1, $2, 'Comercial', 'azul', true, 0) on conflict (id) do nothing`, [FUNIL, EMPRESA]);
  await db.query(
    `insert into etapa (id, empresa_id, funil_id, nome, cor, posicao, tipo) values
       ($1, $5, $6, 'Novo', 'cinza', 0, 'normal'), ($2, $5, $6, 'Contato', 'azul', 1, 'normal'),
       ($3, $5, $6, 'Proposta', 'roxo', 2, 'normal'), ($4, $5, $6, 'Ganho', 'verde', 3, 'ganho')
     on conflict (id) do nothing`,
    [NOVO, CONTATO, PROPOSTA, GANHO, EMPRESA, FUNIL],
  );
  await db.query(
    `insert into lead (id, empresa_id, nome, telefone, funil_id, etapa_id, responsavel_id, origem, status, etapa_desde) values
       ($1, $3, 'Maria Souza', '5534999990001', $4, $5, $6, 'site', 'ativo', now() - interval '3 days'),
       ($2, $3, 'João Lima', '5534999990002', $4, $5, null, 'indicacao', 'ativo', now() - interval '3 days')
     on conflict (id) do nothing`,
    [LEAD, LEAD2, EMPRESA, FUNIL, NOVO, MEMBRO],
  );

  let automacaoId = null;
  let eventoId = null;
  let execucaoId = null;

  await cenario('automacao_controle nasce com uma linha em modo simulacao e captura ligada', async () => {
    const c = await um(`select modo, captura_ligada from automacao_controle where id`);
    espera(c && c.modo === 'simulacao' && c.captura_ligada === true, `controle: ${json(c)}`);
    espera((await n(`select count(*)::int as n from automacao_controle`)) === 1, 'mais de uma linha de controle');
  });

  await cenario('automacao_salvar cria ativa com versão 1; editar a definição versiona (2) e automacao_versao é imutável (55000)', async () => {
    await como(null, 'service_role');
    const def = definicao({ tipo: 'lead_mudou_coluna', funil_id: FUNIL, de: { tipo: 'qualquer' }, para: { tipo: 'etapas', ids: [PROPOSTA] } }, [tarefa], { intervalo_minimo_min: 5 });
    const r = (await um(`select automacao_salvar($1, null, $2, $3::jsonb) as r`, [EMPRESA, ADMIN, json({ nome: 'Proposta enviada', status: 'ativa', definicao: def })])).r;
    espera(r.ok === true && r.automacao?.versao === 1 && r.automacao?.status === 'ativa' && r.automacao?.gatilho_tipo === 'lead_mudou_coluna', `salvar: ${json(r)}`);
    automacaoId = r.automacao.id;
    espera((await n(`select count(*)::int as n from automacao_versao where automacao_id = $1`, [automacaoId])) === 1, 'sem a versão 1');

    const def2 = { ...def, passos: [{ ...tarefa, titulo: 'Cobrar {{lead.nome}}' }] };
    const r2 = (await um(`select automacao_salvar($1, $2, $3, $4::jsonb, 1) as r`, [EMPRESA, automacaoId, ADMIN, json({ definicao: def2 })])).r;
    espera(r2.ok === true && r2.automacao.versao === 2, `editar: ${json(r2)}`);
    espera((await n(`select count(*)::int as n from automacao_versao where automacao_id = $1`, [automacaoId])) === 2, 'sem a versão 2');
    const r3 = (await um(`select automacao_salvar($1, $2, $3, $4::jsonb, 1) as r`, [EMPRESA, automacaoId, ADMIN, json({ nome: 'Outro nome' })])).r;
    espera(r3.ok === false && r3.codigo === 'VERSAO', `versão esperada errada: ${json(r3)}`);
    await esperaErro(`update automacao_versao set definicao = '{}'::jsonb where automacao_id = $1 and versao = 1`, '55000', [automacaoId]);
    const semGatilho = (await um(`select automacao_salvar($1, null, $2, $3::jsonb) as r`, [EMPRESA, ADMIN, json({ nome: 'Sem gatilho', status: 'ativa', definicao: definicao(null) })])).r;
    espera(semGatilho.ok === false && semGatilho.codigo === 'SEM_GATILHO', `ativa sem gatilho: ${json(semGatilho)}`);
  });

  await cenario('checks: nome curto (23514), definicao > 128 KB (23514), dados do evento > 8 KB (23514), status sem gatilho (23514)', async () => {
    await como(null, 'service_role');
    await esperaErro(`insert into automacao (empresa_id, nome, definicao) values ($1, 'ab', '{}'::jsonb)`, '23514', [EMPRESA]);
    const grande = json({ v: 1, gatilho: null, x: 'a'.repeat(131072) });
    await esperaErro(`insert into automacao (empresa_id, nome, definicao) values ($1, 'Grande demais', $2::jsonb)`, '23514', [EMPRESA, grande]);
    await esperaErro(`insert into automacao_evento (empresa_id, lead_id, tipo, dados, ator) values ($1, $2, 'lead_criado', $3::jsonb, 'sistema')`, '23514', [EMPRESA, LEAD, json({ x: 'b'.repeat(8192) })]);
    await esperaErro(`insert into automacao (empresa_id, nome, status, definicao) values ($1, 'Ativa sem gatilho', 'ativa', '{"v":1,"gatilho":null}'::jsonb)`, '23514', [EMPRESA]);
    await esperaErro(`insert into automacao_evento (empresa_id, lead_id, tipo, dados, ator) values ($1, $2, 'parado_na_coluna', '{}'::jsonb, 'sistema')`, '23514', [EMPRESA, LEAD]);
  });

  await cenario('mover_lead (8) como usuário enfileira lead_alterado com dados.mudou e dados.etapa {de_id, para_id, de_nome, para_nome}; ator usuario', async () => {
    await como(ADMIN);
    await db.query(`select mover_lead($1, $2)`, [LEAD, PROPOSTA]);
    await voltar();
    const e = await um(`select * from automacao_evento where lead_id = $1 order by id desc limit 1`, [LEAD]);
    espera(e && e.tipo === 'lead_alterado', `evento: ${json(e)}`);
    espera(e.status === 'pendente' && e.ator === 'usuario' && e.ator_usuario_id === ADMIN && e.profundidade === 0, `cabeçalho: ${json(e)}`);
    espera(Array.isArray(e.dados.mudou) && e.dados.mudou.includes('coluna') && !e.dados.mudou.includes('responsavel'), `mudou: ${json(e.dados)}`);
    espera(e.dados.etapa.de_id === NOVO && e.dados.etapa.para_id === PROPOSTA && e.dados.etapa.de_nome === 'Novo' && e.dados.etapa.para_nome === 'Proposta', `etapa: ${json(e.dados.etapa)}`);
    eventoId = e.id;
  });

  await cenario('captura sai cedo: sem regra ativa do tipo (responsável mudou) e com captura_ligada = false não entra nada; nunca derruba o update', async () => {
    const antes = await n(`select count(*)::int as n from automacao_evento`);
    await como(ADMIN);
    await db.query(`update lead set responsavel_id = $2 where id = $1`, [LEAD2, ADMIN]);
    await voltar();
    espera((await n(`select count(*)::int as n from automacao_evento`)) === antes, 'responsavel_mudou sem regra gerou evento');
    await db.query(`update automacao_controle set captura_ligada = false where id`);
    await como(ADMIN);
    await db.query(`select mover_lead($1, $2)`, [LEAD2, PROPOSTA]);
    await voltar();
    espera((await n(`select count(*)::int as n from automacao_evento`)) === antes, 'captura desligada gerou evento');
    await db.query(`update automacao_controle set captura_ligada = true where id`);
    // sem sessão e sem ator: seed/SQL direto não enfileira
    await db.query(`update lead set etapa_id = $2 where id = $1`, [LEAD2, CONTATO]);
    espera((await n(`select count(*)::int as n from automacao_evento`)) === antes, 'update sem sessão gerou evento');
  });

  await cenario('lead_criado: inserir um lead com regra lead_criado ativa enfileira com dados.etapa_id/origem', async () => {
    await como(null, 'service_role');
    const r = (await um(`select automacao_salvar($1, null, $2, $3::jsonb) as r`, [EMPRESA, ADMIN, json({ nome: 'Boas-vindas', status: 'ativa', definicao: definicao({ tipo: 'lead_criado', funis: [], origens: [] }, [tarefa]) })])).r;
    espera(r.ok, json(r));
    await como(ADMIN);
    const novoLead = (await um(`insert into lead (empresa_id, nome, funil_id, etapa_id, origem) values ($1, 'Lead Novo', $2, $3, 'anuncio') returning id`, [EMPRESA, FUNIL, NOVO])).id;
    await voltar();
    const e = await um(`select * from automacao_evento where lead_id = $1`, [novoLead]);
    espera(e && e.tipo === 'lead_criado' && e.dados.etapa_id === NOVO && e.dados.origem === 'anuncio' && e.dados.etapa_nome === 'Novo', `lead_criado: ${json(e)}`);
    await como(null, 'service_role');
    await db.query(`select automacao_apagar($1, $2, $3)`, [EMPRESA, r.automacao.id, ADMIN]);
    await voltar();
    await db.query(`delete from automacao_evento where lead_id = $1`, [novoLead]);
    await db.query(`delete from lead where id = $1`, [novoLead]);
  });

  await cenario('automacao_pegar_eventos reivindica (processando, tentativas + 1, locked_until) e respeita o lease: nada de novo até locked_until vencer', async () => {
    await como(null, 'service_role');
    const pegos = await q(`select * from automacao_pegar_eventos(50)`);
    espera(pegos.length === 1 && pegos[0].id === eventoId, `pegou ${pegos.length}: ${json(pegos.map((p) => p.id))}`);
    espera(pegos[0].status === 'processando' && pegos[0].tentativas === 1 && pegos[0].locked_until !== null, `reivindicado: ${json(pegos[0])}`);
    const deNovo = await q(`select * from automacao_pegar_eventos(50)`);
    espera(deNovo.length === 0, 'pegou de novo com o lease ativo');
    await voltar();
    await db.query(`update automacao_evento set locked_until = now() - interval '1 second' where id = $1`, [eventoId]);
    await como(null, 'service_role');
    const vencido = await q(`select * from automacao_pegar_eventos(50)`);
    espera(vencido.length === 1 && vencido[0].tentativas === 2, `lease vencido: ${json(vencido)}`);
    // disponivel_em no futuro: pendente mas ainda não vencido não é pego
    await voltar();
    await db.query(`update automacao_evento set status = 'pendente', locked_until = null, disponivel_em = now() + interval '10 minutes' where id = $1`, [eventoId]);
    await como(null, 'service_role');
    espera((await q(`select * from automacao_pegar_eventos(50)`)).length === 0, 'pegou evento com disponivel_em no futuro');
    await voltar();
    await db.query(`update automacao_evento set disponivel_em = now() where id = $1`, [eventoId]);
  });

  await cenario('execução: a segunda do mesmo (automacao_id, evento_id) dá 23505; uma segunda ativa do mesmo (automacao_id, lead_id) também', async () => {
    await como(null, 'service_role');
    execucaoId = (await um(
      `insert into automacao_execucao (empresa_id, automacao_id, versao, lead_id, evento_id, contexto) values ($1, $2, 2, $3, $4, '{}'::jsonb) returning id`,
      [EMPRESA, automacaoId, LEAD, eventoId],
    )).id;
    await esperaErro(`insert into automacao_execucao (empresa_id, automacao_id, versao, lead_id, evento_id) values ($1, $2, 2, $3, $4)`, '23505', [EMPRESA, automacaoId, LEAD, eventoId]);
    await esperaErro(`insert into automacao_execucao (empresa_id, automacao_id, versao, lead_id, evento_id) values ($1, $2, 2, $3, $4)`, '23505', [EMPRESA, automacaoId, LEAD, eventoId + 1000]);
    // terminada não conta para o índice parcial
    const outra = (await um(`insert into automacao_execucao (empresa_id, automacao_id, versao, lead_id, evento_id, status, terminada_em) values ($1, $2, 2, $3, $4, 'concluida', now()) returning id`, [EMPRESA, automacaoId, LEAD, eventoId + 2000])).id;
    await db.query(`delete from automacao_execucao where id = $1`, [outra]);
    // passos: (execucao_id, indice, tentativa) único
    await db.query(`insert into automacao_execucao_passo (execucao_id, empresa_id, automacao_id, indice, tipo, tentativa, status) values ($1, $2, $3, 0, 'criar_tarefa', 1, 'executando')`, [execucaoId, EMPRESA, automacaoId]);
    await esperaErro(`insert into automacao_execucao_passo (execucao_id, empresa_id, automacao_id, indice, tipo, tentativa, status) values ($1, $2, $3, 0, 'criar_tarefa', 1, 'executando')`, '23505', [execucaoId, EMPRESA, automacaoId]);
  });

  await cenario('automacao_pegar_execucoes: pega a vencida de automação ativa com lease; pausada segura; proximo_em no futuro não sai', async () => {
    await como(null, 'service_role');
    const pegas = await q(`select * from automacao_pegar_execucoes(20)`);
    espera(pegas.length === 1 && pegas[0].id === execucaoId && pegas[0].locked_until !== null, `pegou: ${json(pegas.map((p) => p.id))}`);
    espera((await q(`select * from automacao_pegar_execucoes(20)`)).length === 0, 'pegou de novo com o lease');
    await voltar();
    await db.query(`update automacao_execucao set locked_until = null where id = $1`, [execucaoId]);
    await como(null, 'service_role');
    const pausa = (await um(`select automacao_mudar_status($1, $2, $3, 'pausada', 'teste') as r`, [EMPRESA, automacaoId, ADMIN])).r;
    espera(pausa.ok === true && pausa.automacao.status === 'pausada', json(pausa));
    espera((await q(`select * from automacao_pegar_execucoes(20)`)).length === 0, 'pegou execução de automação pausada');
    const volta = (await um(`select automacao_mudar_status($1, $2, $3, 'ativa') as r`, [EMPRESA, automacaoId, ADMIN])).r;
    espera(volta.ok === true && volta.automacao.status === 'ativa' && volta.automacao.status_motivo === null, json(volta));
    await voltar();
    await db.query(`update automacao_execucao set status = 'esperando', proximo_em = now() + interval '1 day' where id = $1`, [execucaoId]);
    await como(null, 'service_role');
    espera((await q(`select * from automacao_pegar_execucoes(20)`)).length === 0, 'pegou execução esperando com proximo_em no futuro');
    await voltar();
    await db.query(`update automacao_execucao set proximo_em = now() - interval '1 minute' where id = $1`, [execucaoId]);
    await como(null, 'service_role');
    espera((await q(`select * from automacao_pegar_execucoes(20)`)).length === 1, 'não pegou a espera vencida');
    const pausadaSistema = (await um(`select automacao_mudar_status($1, $2, null, 'pausada_pelo_sistema', 'Excesso') as r`, [EMPRESA, automacaoId])).r;
    espera(pausadaSistema.ok === true && pausadaSistema.automacao.status_motivo === 'Excesso', json(pausadaSistema));
    const naoAtiva = (await um(`select automacao_mudar_status($1, $2, null, 'pausada_pelo_sistema', 'de novo') as r`, [EMPRESA, automacaoId])).r;
    espera(naoAtiva.ok === false && naoAtiva.codigo === 'NAO_ATIVA', json(naoAtiva));
    await db.query(`select automacao_mudar_status($1, $2, $3, 'ativa')`, [EMPRESA, automacaoId, ADMIN]);
  });

  await cenario('automacao_mexer_no_lead move com ator automacao (GUC): o evento gerado leva origem_automacao_id e profundidade + 1; p_esperado errado = mudou_no_meio', async () => {
    await como(null, 'service_role');
    const errado = (await um(`select automacao_mexer_no_lead($1, $2, $3, $4, 0, 0, $5::jsonb, $6::jsonb) as r`, [EMPRESA, LEAD, automacaoId, execucaoId, json({ etapa_id: CONTATO }), json({ etapa_id: NOVO })])).r;
    espera(errado.aplicado === false && errado.motivo === 'mudou_no_meio', json(errado));
    const r = (await um(`select automacao_mexer_no_lead($1, $2, $3, $4, 0, 1, $5::jsonb, $6::jsonb) as r`, [EMPRESA, LEAD, automacaoId, execucaoId, json({ etapa_id: CONTATO }), json({ etapa_id: PROPOSTA })])).r;
    espera(r.aplicado === true, json(r));
    await voltar();
    const lead = await um(`select etapa_id, funil_id from lead where id = $1`, [LEAD]);
    espera(lead.etapa_id === CONTATO && lead.funil_id === FUNIL, `lead não moveu: ${json(lead)}`);
    const e = await um(`select * from automacao_evento where lead_id = $1 order by id desc limit 1`, [LEAD]);
    espera(e.ator === 'automacao' && e.origem_automacao_id === automacaoId && e.origem_execucao_id === execucaoId && e.profundidade === 2, `evento da automação: ${json(e)}`);
    espera(e.dados.etapa.de_nome === 'Proposta' && e.dados.etapa.para_nome === 'Contato', json(e.dados));
    // o GUC não vaza para fora da transação da RPC
    espera((await um(`select coalesce(current_setting('recria.ator', true), '') as v`)).v === '', 'recria.ator vazou');
    await como(null, 'service_role');
    const resp = (await um(`select automacao_mexer_no_lead($1, $2, $3, $4, 1, 1, $5::jsonb, '{}'::jsonb) as r`, [EMPRESA, LEAD, automacaoId, execucaoId, json({ responsavel_id: ADMIN })])).r;
    espera(resp.aplicado === true, json(resp));
    const invalido = (await um(`select automacao_mexer_no_lead($1, $2, $3, $4, 1, 1, $5::jsonb, '{}'::jsonb) as r`, [EMPRESA, LEAD, automacaoId, execucaoId, json({ responsavel_id: ADMIN_OUTRA })])).r;
    espera(invalido.aplicado === false && invalido.motivo === 'destino_invalido', json(invalido));
    const sumiu = (await um(`select automacao_mexer_no_lead($1, '00000000-0000-4000-8000-000000000000', $2, $3, 0, 0, '{}'::jsonb, '{}'::jsonb) as r`, [EMPRESA, automacaoId, execucaoId])).r;
    espera(sumiu.aplicado === false && sumiu.motivo === 'lead_sumiu', json(sumiu));
    await voltar();
    await db.query(`delete from automacao_execucao where id = $1`, [execucaoId]);
  });

  await cenario('fn_compromisso_para_fila: inserir compromisso enfileira agendamento/marcado; mudar o status para realizado enfileira realizado', async () => {
    await como(null, 'service_role');
    const r = (await um(`select automacao_salvar($1, null, $2, $3::jsonb) as r`, [EMPRESA, ADMIN, json({ nome: 'Pós-reunião', status: 'ativa', definicao: definicao({ tipo: 'agendamento', eventos: ['realizado', 'faltou'] }, [tarefa]) })])).r;
    espera(r.ok, json(r));
    await como(ADMIN);
    const comp = (await um(`insert into compromisso (empresa_id, lead_id, titulo, inicio_em, fim_em, status, responsavel_id) values ($1, $2, 'Avaliação', now() + interval '1 day', now() + interval '1 day 1 hour', 'agendado', $3) returning id`, [EMPRESA, LEAD, MEMBRO])).id;
    await db.query(`update compromisso set status = 'realizado' where id = $1`, [comp]);
    await db.query(`update compromisso set observacoes = 'sem mudar status' where id = $1`, [comp]);
    await voltar();
    const eventos = await q(`select dados ->> 'evento' as evento, dados from automacao_evento where tipo = 'agendamento' and lead_id = $1 order by id`, [LEAD]);
    espera(eventos.length === 2 && eventos[0].evento === 'marcado' && eventos[1].evento === 'realizado', `agendamento: ${json(eventos)}`);
    espera(eventos[1].dados.compromisso_id === comp && eventos[1].dados.titulo === 'Avaliação' && eventos[1].dados.responsavel_id === MEMBRO, json(eventos[1].dados));
    await como(null, 'service_role');
    await db.query(`select automacao_apagar($1, $2, $3)`, [EMPRESA, r.automacao.id, ADMIN]);
  });

  await cenario('automacao_varrer_parados: um disparo por estadia, só para quem completou o tempo depois da ativação; a segunda varredura não repete', async () => {
    await como(null, 'service_role');
    const r = (await um(`select automacao_salvar($1, null, $2, $3::jsonb) as r`, [EMPRESA, ADMIN, json({ nome: 'Parado em Contato', status: 'ativa', definicao: definicao({ tipo: 'parado_na_coluna', funil_id: FUNIL, etapas: [CONTATO], quantidade: 1, unidade: 'horas' }, [tarefa]) })])).r;
    espera(r.ok, json(r));
    const parado = r.automacao.id;
    await voltar();
    // LEAD está em Contato desde "agora" (acabou de ser movido): ainda não completou 1 h
    espera((await um(`select etapa_id from lead where id = $1`, [LEAD])).etapa_id === CONTATO, 'o lead não está em Contato');
    await como(null, 'service_role');
    espera(Number((await um(`select automacao_varrer_parados(500) as n`)).n) === 0, 'disparou antes da hora');
    await voltar();
    // parado há 2 h, mas completou a 1 h ANTES da ativação (agora): não dispara
    await db.query(`update lead set etapa_desde = now() - interval '2 hours' where id = $1`, [LEAD]);
    await como(null, 'service_role');
    espera(Number((await um(`select automacao_varrer_parados(500) as n`)).n) === 0, 'disparou para quem já estava parado antes da ativação');
    await voltar();
    await db.query(`update automacao set ativada_em = now() - interval '3 hours' where id = $1`, [parado]);
    await como(null, 'service_role');
    espera(Number((await um(`select automacao_varrer_parados(500) as n`)).n) === 1, 'não disparou para o parado depois da ativação');
    espera(Number((await um(`select automacao_varrer_parados(500) as n`)).n) === 0, 'disparou duas vezes para a mesma estadia');
    await voltar();
    const e = await um(`select * from automacao_evento where tipo = 'parado_na_coluna' and lead_id = $1`, [LEAD]);
    espera(e && e.automacao_id === parado && e.ator === 'sistema' && e.dados.etapa_id === CONTATO && e.dados.etapa_nome === 'Contato', `parado: ${json(e)}`);
    espera((await n(`select count(*)::int as n from automacao_parado_disparo where automacao_id = $1`, [parado])) === 1, 'parado_disparo');
    // lead ganho/arquivado não entra
    await db.query(`update lead set status = 'arquivado', etapa_desde = now() - interval '5 hours' where id = $1`, [LEAD2]);
    await db.query(`update lead set etapa_id = $2 where id = $1`, [LEAD2, CONTATO]);
    await como(null, 'service_role');
    espera(Number((await um(`select automacao_varrer_parados(500) as n`)).n) === 0, 'disparou para lead arquivado');
    await db.query(`select automacao_apagar($1, $2, $3)`, [EMPRESA, parado, ADMIN]);
    await voltar();
    await db.query(`update lead set status = 'ativo' where id = $1`, [LEAD2]);
  });

  await cenario('RLS: a outra empresa não vê automações, eventos nem execuções; usuário não insere em automacao (42501); controle legível por todos', async () => {
    await como(ADMIN_OUTRA);
    espera((await n(`select count(*)::int as n from automacao`)) === 0, 'outra empresa vê automações');
    espera((await n(`select count(*)::int as n from automacao_evento`)) === 0, 'outra empresa vê eventos');
    espera((await n(`select count(*)::int as n from automacao_execucao`)) === 0, 'outra empresa vê execuções');
    espera((await n(`select count(*)::int as n from automacao_controle`)) === 1, 'controle invisível');
    await como(MEMBRO);
    espera((await n(`select count(*)::int as n from automacao where excluida_em is null`)) >= 1, 'membro não vê a automação da empresa');
    espera((await n(`select count(*)::int as n from automacao_evento`)) >= 1, 'membro não vê os eventos da empresa');
    await esperaErro(`insert into automacao (empresa_id, nome, definicao) values ($1, 'Pela porta errada', '{}'::jsonb)`, '42501', [EMPRESA]);
    await esperaErro(`update automacao_controle set modo = 'real' where id`, '42501');
    await esperaErro(`select * from automacao_pegar_eventos(1)`, '42501');
    await esperaErro(`select automacao_salvar($1, null, $2, '{}'::jsonb)`, '42501', [EMPRESA, MEMBRO]);
  });

  await cenario('automacao_controle_mudar_modo: membro recebe 42501; admin muda para real e volta; o servidor (service role) também pode', async () => {
    await como(MEMBRO);
    await esperaErro(`select automacao_controle_mudar_modo('real')`, '42501');
    await como(ADMIN);
    const r = (await um(`select automacao_controle_mudar_modo('real') as r`)).r;
    espera(r.ok === true && r.modo === 'real', json(r));
    await voltar();
    espera((await um(`select modo from automacao_controle where id`)).modo === 'real', 'modo não mudou');
    await como(null, 'service_role');
    await db.query(`select automacao_controle_mudar_modo('simulacao')`);
    await esperaErro(`select automacao_controle_mudar_modo('turbo')`, '22023');
    await voltar();
    espera((await um(`select modo from automacao_controle where id`)).modo === 'simulacao', 'modo não voltou');
  });

  await cenario('criar_tarefa idempotente: atividade com (automacao_execucao_id, automacao_passo) repetido dá 23505 (unique parcial da 0004)', async () => {
    await como(null, 'service_role');
    const exec = (await um(`insert into automacao_execucao (empresa_id, automacao_id, versao, lead_id, evento_id) values ($1, $2, 2, $3, 777001) returning id`, [EMPRESA, automacaoId, LEAD])).id;
    await db.query(`insert into atividade (empresa_id, titulo, origem, lead_id, responsavel_id, automacao_execucao_id, automacao_passo) values ($1, 'Ligar para Maria', 'automacao', $2, $3, $4, 0)`, [EMPRESA, LEAD, MEMBRO, exec]);
    await esperaErro(`insert into atividade (empresa_id, titulo, origem, lead_id, responsavel_id, automacao_execucao_id, automacao_passo) values ($1, 'Ligar para Maria', 'automacao', $2, $3, $4, 0)`, '23505', [EMPRESA, LEAD, MEMBRO, exec]);
    // manuais ficam fora do índice
    await db.query(`insert into atividade (empresa_id, titulo, lead_id) values ($1, 'Manual 1', $2), ($1, 'Manual 2', $2)`, [EMPRESA, LEAD]);
    await db.query(`delete from automacao_execucao where id = $1`, [exec]);
  });

  await cenario('0007 em PGlite: fn_automacoes_tem_trabalho responde pela fila; fn_chamar_tarefa não faz nada sem Vault/pg_net; automacao_limpeza roda', async () => {
    await como(null, 'service_role');
    espera((await um(`select fn_automacoes_tem_trabalho() as v`)).v === true, 'com evento pendente devia haver trabalho');
    await voltar();
    await db.query(`update automacao_evento set status = 'processado', processado_em = now(), locked_until = null`);
    await db.query(`update automacao set status = 'pausada' where excluida_em is null`);
    await como(null, 'service_role');
    espera((await um(`select fn_automacoes_tem_trabalho() as v`)).v === false, 'sem pendência devia não haver trabalho');
    await db.query(`select fn_chamar_tarefa('/api/tarefas/automacoes')`);
    await db.query(`select fn_chamar_tarefa_automacoes()`);
    await db.query(`select automacao_limpeza()`);
    await voltar();
    await db.query(`update automacao set status = 'ativa' where excluida_em is null and gatilho_tipo is not null`);
    espera((await n(`select count(*)::int as n from pg_namespace where nspname = 'cron'`)) === 0, 'este teste espera um banco sem pg_cron (PGlite)');
    await db.query(`update automacao_evento set ocorrido_em = now() - interval '40 days'`);
    await como(null, 'service_role');
    await db.query(`select automacao_limpeza()`);
    await voltar();
    espera((await n(`select count(*)::int as n from automacao_evento`)) === 0, 'a limpeza não apagou os eventos processados velhos');
  });

  await cenario('0007 em PGlite: fn_lembretes_tem_trabalho só responde true com compromisso a lembrar na janela de 60 min', async () => {
    await como(null, 'service_role');
    espera((await um(`select fn_lembretes_tem_trabalho() as v`)).v === false, 'sem compromisso na janela devia não haver lembrete');
    await voltar();
    const c = (await um(`insert into compromisso (empresa_id, lead_id, titulo, inicio_em, fim_em, status) values ($1, $2, 'Lembrete', now() + interval '30 minutes', now() + interval '60 minutes', 'agendado') returning id`, [EMPRESA, LEAD2])).id;
    await como(null, 'service_role');
    espera((await um(`select fn_lembretes_tem_trabalho() as v`)).v === true, 'compromisso em 30 min sem lembrete devia ser trabalho');
    await db.query(`select fn_chamar_tarefa_lembretes()`);
    await voltar();
    await db.query(`update compromisso set lembrete_enviado_em = now() where id = $1`, [c]);
    await como(null, 'service_role');
    espera((await um(`select fn_lembretes_tem_trabalho() as v`)).v === false, 'com o lembrete carimbado devia não haver trabalho');
    await voltar();
    await db.query(`delete from compromisso where id = $1`, [c]);
  });
}
