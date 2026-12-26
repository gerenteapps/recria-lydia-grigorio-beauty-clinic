// cenarios/assinaturas.mjs · Cenários do módulo Assinaturas (0006_assinaturas.sql) no PGlite.
//
// Contrato com o runner (supabase/testes/rodar.mjs carrega cenarios/*.mjs por glob e chama
// `export default async function (t)` depois de aplicar shim → 0001 … 0007 → seed):
//   t.db                      PGlite aberto
//   t.q(sql, params)          → linhas · t.um(sql, params) → 1ª linha · t.n(sql, params) → Number(linhas[0].n)
//   t.como(sub, role)         entra como um papel do Supabase (claims em request.jwt.claims + set role)
//   t.voltar()                volta a postgres
//   t.cenario(nome, fn)       registra OK/FALHOU e chama voltar() no fim
//   t.espera(cond, msg) · t.esperaErro(sql, sqlstate, params)
// Cria as próprias empresas/usuários direto nas tabelas (session_replication_role = replica, sem o
// gatilho da 0001), porque a 0001 só deixa nascer uma empresa pelo cadastro. Os payloads são os
// mesmos de lib/abacatepay/fixtures (webhooks reais da AbacatePay v2).

import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const pasta = dirname(fileURLToPath(import.meta.url));
const fixtures = join(pasta, "..", "..", "..", "lib", "abacatepay", "fixtures");
const fixture = async (nome) => JSON.parse(await readFile(join(fixtures, `${nome}.json`), "utf8"));

// Ids fixos do cenário (prefixo 0006 para não colidir com os de outros cenários)
const EMPRESA_A = "00000000-0000-4000-8000-000600000a01";
const EMPRESA_B = "00000000-0000-4000-8000-000600000b01";
const ADMIN_A = "00000000-0000-4000-8000-0006000000a1";
const MEMBRO_A = "00000000-0000-4000-8000-0006000000a2";
const ADMIN_B = "00000000-0000-4000-8000-0006000000b1";

export const nome = "assinaturas";
export const depende = ["0001_base.sql", "0002_crm.sql", "0006_assinaturas.sql"];

export default async function cenariosAssinaturas(t) {
  const { db, q, um, n, como, voltar, cenario, espera, esperaErro } = t;
  const servico = () => como(null, "service_role");
  const sha = "a".repeat(64);

  // Evento de webhook com o externalId apontando para a nossa assinatura e um id de evento próprio
  async function evento(nomeDaFixture, assinaturaId, sufixo = "") {
    const corpo = await fixture(nomeDaFixture);
    corpo.id = `${corpo.id}${sufixo}`;
    if (corpo.data?.checkout) corpo.data.checkout.externalId = assinaturaId;
    return corpo;
  }
  async function registrar(corpo, status = "recebido") {
    return (await um(
      `select registrar_evento_abacatepay($1, $2, $3::jsonb, $4, $5, $6) as r`,
      [corpo.id, corpo.event, JSON.stringify(corpo), sha, corpo.devMode === true, status],
    )).r;
  }
  const aplicar = async (idExterno) => (await um(`select aplicar_evento_assinatura($1) as r`, [idExterno])).r;

  // --- base: duas empresas, admin e membro na A, admin na B ------------------------------------
  let base = true;
  await cenario("0006 · base: duas empresas e três usuários (sem o gatilho da 0001)", async () => {
    await voltar();
    await db.exec("set session_replication_role = replica");
    try {
      for (const [id, email] of [[ADMIN_A, "admin-a@0006.teste"], [MEMBRO_A, "membro-a@0006.teste"], [ADMIN_B, "admin-b@0006.teste"]]) {
        await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1::uuid, $2, '{}'::jsonb) on conflict (id) do nothing`, [id, email]);
      }
      await db.query(`insert into empresa (id, nome, slug, dono_id) values ($1::uuid, 'Empresa A (0006)', 'empresa-a-0006', $2::uuid) on conflict (id) do nothing`, [EMPRESA_A, ADMIN_A]);
      await db.query(`insert into empresa (id, nome, slug, dono_id) values ($1::uuid, 'Empresa B (0006)', 'empresa-b-0006', $2::uuid) on conflict (id) do nothing`, [EMPRESA_B, ADMIN_B]);
      await db.query(`insert into usuario (id, empresa_id, nome, email, papel) values ($1::uuid, $2::uuid, 'Admin A', 'admin-a@0006.teste', 'admin') on conflict (id) do nothing`, [ADMIN_A, EMPRESA_A]);
      await db.query(`insert into usuario (id, empresa_id, nome, email, papel) values ($1::uuid, $2::uuid, 'Membro A', 'membro-a@0006.teste', 'membro') on conflict (id) do nothing`, [MEMBRO_A, EMPRESA_A]);
      await db.query(`insert into usuario (id, empresa_id, nome, email, papel) values ($1::uuid, $2::uuid, 'Admin B', 'admin-b@0006.teste', 'admin') on conflict (id) do nothing`, [ADMIN_B, EMPRESA_B]);
    } finally {
      await db.exec("reset session_replication_role");
    }
    espera((await n(`select count(*) as n from usuario where id in ($1::uuid, $2::uuid, $3::uuid)`, [ADMIN_A, MEMBRO_A, ADMIN_B])) === 3, "os 3 usuários existem");
  }).catch(() => { base = false; });
  if (!base) return;

  let planoMensal;
  let planoAnual;
  await cenario("0006 · admin cria planos (mensal e anual); membro não cria; outra empresa não vê", async () => {
    await como(ADMIN_A);
    planoMensal = (await um(`insert into plano (nome, preco_centavos, periodicidade) values ('Plano Mensal', 9700, 'mensal') returning id, empresa_id`)).id;
    planoAnual = (await um(`insert into plano (nome, descricao, preco_centavos, periodicidade) values ('Plano Anual', 'Doze meses', 120000, 'anual') returning id`)).id;
    espera((await um(`select empresa_id from plano where id = $1::uuid`, [planoMensal])).empresa_id === EMPRESA_A, "empresa_id vem de fn_empresa_atual()");
    await esperaErro(`insert into plano (nome, preco_centavos, periodicidade) values ('Barato demais', 50, 'mensal')`, "23514");
    await esperaErro(`insert into plano (nome, preco_centavos, periodicidade) values ('Ciclo errado', 9700, 'semanal')`, "23514");
    await como(MEMBRO_A);
    espera((await n(`select count(*) as n from plano`)) === 2, "membro lê os planos da empresa");
    await esperaErro(`insert into plano (nome, preco_centavos, periodicidade) values ('Do membro', 9700, 'mensal')`, "42501");
    await como(ADMIN_B);
    espera((await n(`select count(*) as n from plano`)) === 0, "a empresa B não vê os planos da A");
  });

  let clienteA;
  let assinaturaMensal;
  let assinaturaAnual;
  await cenario("0006 · cliente e assinatura pendente pelo app; status, cobrança e evento só pela chave secreta", async () => {
    await como(ADMIN_A);
    clienteA = (await um(`insert into cliente (nome, email, telefone, documento) values ('Maria da Silva', 'maria@exemplo.com.br', '+5511999990000', '12345678901') returning id`)).id;
    await esperaErro(`insert into cliente (nome, email) values ('Repetida', 'maria@exemplo.com.br')`, "23505");
    await esperaErro(`insert into cliente (nome, email) values ('Maiúsculas', 'Maria@Exemplo.com')`, "23514");
    assinaturaMensal = (await um(`insert into assinatura (cliente_id, plano_id) values ($1::uuid, $2::uuid) returning id, status`, [clienteA, planoMensal])).id;
    const linha = await um(`select status, empresa_id from assinatura where id = $1::uuid`, [assinaturaMensal]);
    espera(linha.status === "pendente" && linha.empresa_id === EMPRESA_A, "assinatura nasce pendente na empresa A");
    await esperaErro(`update assinatura set status = 'ativa' where id = $1::uuid`, "42501", [assinaturaMensal]);
    await esperaErro(`update assinatura set url_pagamento = 'https://x' where id = $1::uuid`, "42501", [assinaturaMensal]);
    await esperaErro(`insert into cobranca (empresa_id, assinatura_id, valor_centavos, abacatepay_id) values ($1::uuid, $2::uuid, 9700, 'card_forjado')`, "42501", [EMPRESA_A, assinaturaMensal]);
    await esperaErro(`insert into abacatepay_evento (id_externo, tipo, corpo, hash_corpo) values ('log_forjado', 'subscription.completed', '{}'::jsonb, $1)`, "42501", [sha]);
    await esperaErro(`select registrar_evento_abacatepay('log_x', 'subscription.completed', '{}'::jsonb, $1)`, "42501", [sha]);
    await esperaErro(`select aplicar_evento_assinatura('log_x')`, "42501");
    await esperaErro(`select conciliar_assinaturas()`, "42501");
    await como(ADMIN_B);
    espera((await n(`select count(*) as n from assinatura`)) === 0 && (await n(`select count(*) as n from cliente`)) === 0, "a empresa B não vê cliente nem assinatura da A");
  });

  await cenario("0006 · registrar_evento_abacatepay: novo → inserido; repetido → inserido=false; id_externo único", async () => {
    await servico();
    const corpo = await evento("subscription-completed", assinaturaMensal);
    const primeiro = await registrar(corpo);
    espera(primeiro.inserido === true && primeiro.status === "recebido", `1º registro inserido (${JSON.stringify(primeiro)})`);
    const segundo = await registrar(corpo);
    espera(segundo.inserido === false && segundo.id === primeiro.id && segundo.status === "recebido", `2º registro não insere e devolve o mesmo id (${JSON.stringify(segundo)})`);
    espera((await n(`select count(*) as n from abacatepay_evento where id_externo = $1`, [corpo.id])) === 1, "uma linha só");
    await esperaErro(`insert into abacatepay_evento (id_externo, tipo, corpo, hash_corpo) values ($1, 'subscription.completed', '{}'::jsonb, $2)`, "23505", [corpo.id, sha]);
    const ignorado = await registrar(await evento("checkout-completed-pix", assinaturaMensal), "ignorado");
    espera(ignorado.inserido === true && ignorado.status === "ignorado", "status inicial 'ignorado' é aceito");
    await esperaErro(`select registrar_evento_abacatepay('log_ruim', 'x', '{}'::jsonb, $1, false, 'processado')`, "22023", [sha]);
  });

  await cenario("0006 · subscription.completed → ativa + cobrança paga + próxima cobrança; reaplicar não duplica", async () => {
    await servico();
    const corpo = await evento("subscription-completed", assinaturaMensal);
    const r = await aplicar(corpo.id);
    espera(r.situacao === "processado" && r.assinatura_id === assinaturaMensal && r.empresa_id === EMPRESA_A, `aplicado: ${JSON.stringify(r)}`);
    const a = await um(`select status, abacatepay_assinatura_id, inicio_em, proxima_cobranca_em, cancel_policy from assinatura where id = $1::uuid`, [assinaturaMensal]);
    espera(a.status === "ativa", "assinatura ativa");
    espera(a.abacatepay_assinatura_id === "subs_k2m9x4d7q1", "guardou a subs_");
    espera(a.inicio_em !== null, "inicio_em preenchido");
    const dias = await um(`select extract(epoch from (proxima_cobranca_em - now())) / 86400 as d from assinatura where id = $1::uuid`, [assinaturaMensal]);
    espera(Number(dias.d) > 27 && Number(dias.d) < 32, `próxima cobrança em ~1 mês (${Number(dias.d).toFixed(1)} dias)`);
    const c = await um(`select status, metodo, valor_centavos, abacatepay_id, paga_em, cliente_id from cobranca where assinatura_id = $1::uuid`, [assinaturaMensal]);
    espera(c.status === "paga" && c.metodo === "cartao" && Number(c.valor_centavos) === 9700 && c.abacatepay_id === "card_p0o9i8u7y6" && c.paga_em !== null && c.cliente_id === clienteA, `cobrança paga (${JSON.stringify(c)})`);
    const e = await um(`select status, empresa_id, processado_em from abacatepay_evento where id_externo = $1`, [corpo.id]);
    espera(e.status === "processado" && e.empresa_id === EMPRESA_A && e.processado_em !== null, "evento processado e ligado à empresa");
    const de_novo = await aplicar(corpo.id);
    espera(de_novo.situacao === "duplicado", `reaplicar → duplicado (${JSON.stringify(de_novo)})`);
    espera((await n(`select count(*) as n from cobranca where assinatura_id = $1::uuid`, [assinaturaMensal])) === 1, "continua uma cobrança só");
    // o mesmo evento chegando de novo com outro id de log (retentativa fora do padrão) também não duplica a cobrança
    const repetido = await evento("subscription-completed", assinaturaMensal, "-retry");
    await registrar(repetido);
    const r2 = await aplicar(repetido.id);
    espera(r2.situacao === "processado", "retentativa com outro log id processa");
    espera((await n(`select count(*) as n from cobranca where assinatura_id = $1::uuid`, [assinaturaMensal])) === 1, "registrar_pagamento segurou a duplicata pelo abacatepay_id");
  });

  await cenario("0006 · registrar_pagamento idempotente por abacatepay_id (avança pendente → paga)", async () => {
    await servico();
    const p1 = (await um(`select registrar_pagamento('pix_char_teste01', $1::uuid, 9700, 'pix', 'pendente', null, 'https://app.abacatepay.com/pay/x') as r`, [assinaturaMensal])).r;
    espera(p1.inserido === true, "1ª chamada insere");
    const p2 = (await um(`select registrar_pagamento('pix_char_teste01', $1::uuid, 9700, 'pix', 'paga') as r`, [assinaturaMensal])).r;
    espera(p2.inserido === false && p2.id === p1.id, "2ª chamada não insere e devolve o mesmo id");
    const c = await um(`select status, paga_em, url_pagamento from cobranca where abacatepay_id = 'pix_char_teste01'`);
    espera(c.status === "paga" && c.paga_em !== null && c.url_pagamento !== null, "avançou para paga e manteve a url");
    const p3 = (await um(`select registrar_pagamento('pix_char_teste01', $1::uuid, 9700, 'pix', 'vencida') as r`, [assinaturaMensal])).r;
    espera(p3.inserido === false, "3ª chamada idem");
    espera((await um(`select status from cobranca where abacatepay_id = 'pix_char_teste01'`)).status === "paga", "paga não volta para vencida");
    espera((await n(`select count(*) as n from cobranca where abacatepay_id = 'pix_char_teste01'`)) === 1, "uma linha");
    await esperaErro(`select registrar_pagamento('x', $1::uuid, 1)`, "22023", [assinaturaMensal]);
    await esperaErro(`select registrar_pagamento('pix_char_sem_assinatura', '00000000-0000-4000-8000-000000000000'::uuid, 1)`, "P0002");
    await db.query(`delete from cobranca where abacatepay_id = 'pix_char_teste01'`);
  });

  await cenario("0006 · v_mrr: 9700 + 120000/12 = 19700; security_invoker esconde a outra empresa", async () => {
    await como(ADMIN_A);
    let mrr = await um(`select * from v_mrr`);
    espera(Number(mrr.mrr_centavos) === 9700 && mrr.assinantes_ativos === 1, `só a mensal ativa: ${JSON.stringify(mrr)}`);
    assinaturaAnual = (await um(`insert into assinatura (cliente_id, plano_id) values ($1::uuid, $2::uuid) returning id`, [clienteA, planoAnual])).id;
    mrr = await um(`select * from v_mrr`);
    espera(Number(mrr.mrr_centavos) === 9700 && mrr.assinantes_pendentes === 1, "pendente não entra no MRR");
    await servico();
    await db.query(`select ativar_assinatura($1::uuid, 'subs_q7w8e9r0t1', 'ANNUALLY')`, [assinaturaAnual]);
    await como(ADMIN_A);
    mrr = await um(`select * from v_mrr`);
    espera(Number(mrr.mrr_centavos) === 19700 && mrr.assinantes_ativos === 2, `mensal + anual/12: ${JSON.stringify(mrr)}`);
    await como(MEMBRO_A);
    espera(Number((await um(`select * from v_mrr`)).mrr_centavos) === 19700, "membro vê o mesmo MRR");
    await como(ADMIN_B);
    espera((await q(`select * from v_mrr`)).length === 0, "a empresa B não vê o MRR da A (security_invoker)");
    await servico();
    espera((await q(`select * from v_mrr`)).length === 1, "a chave secreta vê a linha da A");
    await como(ADMIN_A);
    const receita = await um(`select total_centavos, cobrancas from v_receita_mensal where mes = date_trunc('month', now())`);
    espera(Number(receita.total_centavos) === 9700 && receita.cobrancas === 1, `receita do mês = cobranças pagas (${JSON.stringify(receita)})`);
  });

  await cenario("0006 · payment_failed → atrasada; renewed → ativa de novo com a 2ª cobrança", async () => {
    await servico();
    const falhou = await evento("subscription-payment-failed", assinaturaMensal);
    await registrar(falhou);
    const r1 = await aplicar(falhou.id);
    espera(r1.situacao === "processado", `payment_failed aplicado (${JSON.stringify(r1)})`);
    espera((await um(`select status from assinatura where id = $1::uuid`, [assinaturaMensal])).status === "atrasada", "assinatura atrasada");
    const vencida = await um(`select status, valor_centavos from cobranca where abacatepay_id = 'card_f1a2i3l4u5'`);
    espera(vencida.status === "vencida" && Number(vencida.valor_centavos) === 9700, "tentativa registrada como vencida");
    await como(ADMIN_A);
    espera(Number((await um(`select * from v_mrr`)).mrr_centavos) === 10000, "atrasada sai do MRR (fica só a anual)");
    await servico();
    const renovou = await evento("subscription-renewed", assinaturaMensal);
    await registrar(renovou);
    const r2 = await aplicar(renovou.id);
    espera(r2.situacao === "processado" && r2.detalhe === "assinatura renovada", `renewed aplicado (${JSON.stringify(r2)})`);
    espera((await um(`select status from assinatura where id = $1::uuid`, [assinaturaMensal])).status === "ativa", "voltou a ativa");
    espera((await n(`select count(*) as n from cobranca where assinatura_id = $1::uuid and status = 'paga'`, [assinaturaMensal])) === 2, "duas cobranças pagas");
  });

  await cenario("0006 · cancelled NEXT_CYCLE mantém o acesso até o fim do ciclo; conciliar encerra depois; NOW cancela já", async () => {
    await servico();
    const proximo = await evento("subscription-cancelled-next-cycle", assinaturaMensal);
    await registrar(proximo);
    const r = await aplicar(proximo.id);
    espera(r.situacao === "processado" && /fim do ciclo/.test(r.detalhe), `NEXT_CYCLE aplicado (${JSON.stringify(r)})`);
    let a = await um(`select status, cancel_policy, cancelada_em from assinatura where id = $1::uuid`, [assinaturaMensal]);
    espera(a.status === "ativa" && a.cancel_policy === "NEXT_CYCLE" && a.cancelada_em !== null, "continua ativa, marcada para o fim do ciclo");
    let c = (await um(`select conciliar_assinaturas() as r`)).r;
    espera(c.encerradas === 0 && c.atrasadas === 0, `nada a encerrar ainda (${JSON.stringify(c)})`);
    await db.query(`update assinatura set proxima_cobranca_em = now() - interval '1 minute' where id = $1::uuid`, [assinaturaMensal]);
    c = (await um(`select conciliar_assinaturas() as r`)).r;
    espera(c.encerradas === 1, `fim do ciclo passou → encerrada (${JSON.stringify(c)})`);
    a = await um(`select status from assinatura where id = $1::uuid`, [assinaturaMensal]);
    espera(a.status === "encerrada", "status encerrada");
    const agora = await evento("subscription-cancelled-now", assinaturaAnual);
    await registrar(agora);
    const r2 = await aplicar(agora.id);
    espera(r2.situacao === "processado" && /PAYMENT_FAILED/.test(r2.detalhe), `NOW aplicado (${JSON.stringify(r2)})`);
    a = await um(`select status, cancel_policy, cancelada_em from assinatura where id = $1::uuid`, [assinaturaAnual]);
    espera(a.status === "cancelada" && a.cancel_policy === "NOW" && a.cancelada_em !== null, "cancelada já");
    await como(ADMIN_A);
    espera(Number((await um(`select * from v_mrr`)).mrr_centavos) === 0, "MRR zerado");
  });

  await cenario("0006 · checkout.completed (SUBSCRIPTION e avulso), billing.paid v1 e plan_changed → ignorado", async () => {
    await servico();
    const sub = await evento("checkout-completed-subscription", assinaturaMensal);
    await registrar(sub);
    const r1 = await aplicar(sub.id);
    espera(r1.situacao === "ignorado" && /subscription\.completed/.test(r1.detalhe), `checkout.completed SUBSCRIPTION ignorado (${JSON.stringify(r1)})`);
    espera((await um(`select status from abacatepay_evento where id_externo = $1`, [sub.id])).status === "ignorado", "linha marcada como ignorado");
    const pix = await evento("checkout-completed-pix", assinaturaMensal, "-aplicar");
    await registrar(pix);
    espera((await aplicar(pix.id)).situacao === "ignorado", "checkout avulso ignorado");
    const v1 = await fixture("billing-paid-v1");
    await registrar(v1);
    espera((await aplicar(v1.id)).situacao === "ignorado", "billing.paid (v1) ignorado");
    const troca = await evento("subscription-renewed", assinaturaMensal, "-plan");
    troca.event = "subscription.plan_changed";
    await registrar(troca);
    const r4 = await aplicar(troca.id);
    espera(r4.situacao === "ignorado" && r4.assinatura_id === assinaturaMensal, `plan_changed fica registrado sem mexer (${JSON.stringify(r4)})`);
    espera((await n(`select count(*) as n from cobranca where assinatura_id = $1::uuid`, [assinaturaMensal])) === 3, "nenhuma cobrança nova (2 pagas + 1 vencida)");
  });

  await cenario("0006 · conciliar_assinaturas: carência de 3 dias antes de atrasar", async () => {
    await como(ADMIN_A);
    const outra = (await um(`insert into assinatura (cliente_id, plano_id) values ($1::uuid, $2::uuid) returning id`, [clienteA, planoMensal])).id;
    await servico();
    await db.query(`select ativar_assinatura($1::uuid, 'subs_conciliar01', 'MONTHLY', now() - interval '1 month' + interval '2 days')`, [outra]);
    let c = (await um(`select conciliar_assinaturas() as r`)).r;
    espera(c.atrasadas === 0, `2 dias vencida: ainda ativa (${JSON.stringify(c)})`);
    await db.query(`update assinatura set proxima_cobranca_em = now() - interval '4 days' where id = $1::uuid`, [outra]);
    c = (await um(`select conciliar_assinaturas() as r`)).r;
    espera(c.atrasadas === 1, `4 dias vencida: atrasada (${JSON.stringify(c)})`);
    espera((await um(`select status from assinatura where id = $1::uuid`, [outra])).status === "atrasada", "status atrasada");
    c = (await um(`select conciliar_assinaturas() as r`)).r;
    espera(c.atrasadas === 0, "rodar de novo não conta a mesma");
    await db.query(`select cancelar_assinatura($1::uuid, 'NEXT_CYCLE')`, [outra]);
    espera((await um(`select status, cancel_policy from assinatura where id = $1::uuid`, [outra])).status === "cancelada", "NEXT_CYCLE com ciclo já vencido cancela na hora");
  });

  await cenario("0006 · evento sem assinatura correspondente → erro registrado na linha, sem lançar", async () => {
    await servico();
    const perdido = await evento("subscription-completed", "11111111-1111-4111-8111-111111111111", "-perdido");
    perdido.data.checkout.id = "bill_inexistente";
    perdido.data.subscription.id = "subs_inexistente";
    await registrar(perdido);
    const r = await aplicar(perdido.id);
    espera(r.situacao === "erro" && /não encontrada/.test(r.detalhe), `erro devolvido (${JSON.stringify(r)})`);
    const e = await um(`select status, erro from abacatepay_evento where id_externo = $1`, [perdido.id]);
    espera(e.status === "erro" && /bill_inexistente/.test(e.erro), "linha com status erro e detalhe");
    espera((await aplicar("log_que_nao_existe")).situacao === "erro", "evento inexistente → erro sem exceção");
  });
}
