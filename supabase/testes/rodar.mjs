#!/usr/bin/env node
// rodar.mjs · Testes do banco do template num Postgres em WASM (PGlite), sem Docker.
// Ordem: shim do Supabase → migrations/*.sql (glob, ordem alfabética) → seed.sql → cenarios/*.mjs
// (base.mjs primeiro, depois os outros em ordem alfabética; cada um exporta `default async (ctx)`).
// Uma migration que não roda em PGlite (pg_cron, pg_net, Vault) pode se marcar com uma linha
// `-- pglite: pular` entre as 20 primeiras: o runner avisa e segue. Sem a marca, um arquivo que
// cita pg_cron/pg_net é tentado numa transação; se falhar, é desfeito, pulado com aviso, e o
// resto segue (a 0007 se protege sozinha e costuma aplicar; os cenários dela dependem disso).
// Uso: node supabase/testes/rodar.mjs   (sai com código 1 se algo falhar)
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pasta = dirname(fileURLToPath(import.meta.url));
const raiz = join(pasta, '..');
const ler = (rel) => readFile(join(raiz, rel), 'utf8');

const db = new PGlite({ extensions: { pgcrypto } });
await db.waitReady;

// --- apoio (vai no ctx de cada cenário) ------------------------------------------------
const q = async (sql, params = []) => (await db.query(sql, params)).rows;
const um = async (sql, params = []) => (await q(sql, params))[0];
const n = async (sql, params = []) => Number((await um(sql, params)).n);
const linhasAfetadas = async (sql, params = []) => (await db.query(sql, params)).affectedRows ?? 0;

function espera(cond, msg) {
  if (!cond) throw new Error(msg);
}

// Erro esperado: devolve o erro se o SQLSTATE bater; senão lança
async function esperaErro(sql, codigo, params = []) {
  try {
    await db.query(sql, params);
  } catch (e) {
    if (e.code === codigo) return e;
    throw new Error(`esperava SQLSTATE ${codigo}, veio ${e.code}: ${e.message} (${sql})`);
  }
  throw new Error(`esperava SQLSTATE ${codigo}, mas passou: ${sql}`);
}

// Entra como um papel do Supabase com o JWT em request.jwt.claims (como o PostgREST faz)
async function como(sub, role = 'authenticated') {
  const claims = sub ? { sub, role } : { role };
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(claims)]);
  await db.exec(`set role ${role}`);
}
async function voltar() {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claims', '', false)`);
  await db.query(`select set_config('recria.ator', '', false)`);
}

const resultados = [];
async function cenario(nome, fn) {
  try {
    await fn();
    resultados.push({ ok: true, nome });
    console.log(`OK      ${nome}`);
  } catch (e) {
    resultados.push({ ok: false, nome });
    console.log(`FALHOU  ${nome}\n        ${e.message}`);
  } finally {
    await voltar();
  }
}

async function etapa(nome, fn) {
  try {
    await fn();
    console.log(`OK      ${nome}`);
  } catch (e) {
    console.log(`FALHOU  ${nome}\n        ${e.message}`);
    await db.close();
    process.exit(1);
  }
}

// Ids fixos do seed (supabase/seed.sql); os cenários acrescentam os seus em ctx.ids
const ids = {
  EMPRESA: '00000000-0000-0000-0000-00000000e001',
  LEAD: Object.fromEntries(Array.from({ length: 8 }, (_, i) => [i + 1, `00000000-0000-0000-0000-00000000a00${i + 1}`])),
};

// --- shim → migrations → seed -----------------------------------------------------------
await etapa('shim-supabase.sql (auth.users, auth.uid(), papéis, privilégios padrão)', async () => {
  await db.exec(await ler('testes/shim-supabase.sql'));
});

const migrations = (await readdir(join(raiz, 'migrations'))).filter((f) => f.endsWith('.sql')).sort();
espera(migrations.length > 0, 'nenhuma migration em supabase/migrations');
for (const arquivo of migrations) {
  const sql = await ler(`migrations/${arquivo}`);
  if (/^\s*--\s*pglite:\s*pular/im.test(sql.split('\n').slice(0, 20).join('\n'))) {
    console.log(`PULOU   migrations/${arquivo} (marcada "-- pglite: pular": só roda no Supabase)`);
    continue;
  }
  if (/\b(pg_cron|pg_net)\b/i.test(sql)) {
    try {
      await db.transaction(async (tx) => {
        await tx.exec(sql);
      });
      console.log(`OK      migrations/${arquivo}`);
    } catch (e) {
      console.log(`PULOU   migrations/${arquivo} (usa pg_cron/pg_net, que o PGlite não tem: ${e.message.split('\n')[0]})`);
    }
    continue;
  }
  await etapa(`migrations/${arquivo}`, async () => {
    await db.exec(sql);
  });
}

await etapa('seed.sql (empresa demo, funil Comercial, 8 leads, notas)', async () => {
  await db.exec(await ler('seed.sql'));
});

// --- cenários ---------------------------------------------------------------------------
const ctx = { db, q, um, n, linhasAfetadas, espera, esperaErro, como, voltar, cenario, ids };
const cenarios = (await readdir(join(pasta, 'cenarios'))).filter((f) => f.endsWith('.mjs')).sort();
const ordem = [...cenarios.filter((f) => f === 'base.mjs'), ...cenarios.filter((f) => f !== 'base.mjs')];
for (const arquivo of ordem) {
  console.log(`\n--- cenarios/${arquivo}`);
  const mod = await import(pathToFileURL(join(pasta, 'cenarios', arquivo)).href);
  if (typeof mod.default !== 'function') {
    console.log(`FALHOU  cenarios/${arquivo} não exporta default async (ctx)`);
    resultados.push({ ok: false, nome: arquivo });
    continue;
  }
  try {
    await mod.default(ctx);
  } catch (e) {
    console.log(`FALHOU  cenarios/${arquivo} estourou fora de um cenário\n        ${e.message}`);
    resultados.push({ ok: false, nome: arquivo });
    await voltar();
  }
}

// --- resumo -----------------------------------------------------------------------------
const falhas = resultados.filter((r) => !r.ok);
console.log(`\n${resultados.length - falhas.length} de ${resultados.length} cenários OK`);
await db.close();
process.exit(falhas.length ? 1 : 0);
