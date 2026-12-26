# Lydia Grigório Beauty Clinic

Sistema gerado pela Recr.ia (template 0.1.0). O código é seu: fica no seu GitHub, roda na sua Vercel e usa o seu Supabase.

## Módulos

- CRM
- Agenda
- Atividades
- Assinaturas

## Oferta

Plano Mensal: R$ 150,00 por mês.

## Rodar na sua máquina

1. Instale o Node.js 22 ou mais novo.
2. Copie `.env.example` para `.env.local` e preencha com os valores do seu projeto Supabase (Project Settings › API).
3. `npm install`
4. `npm run dev` e abra http://localhost:3500

## Banco de dados

As migrations ficam em `supabase/migrations/` e a Recr.ia já as aplicou no seu projeto ao publicar. Para aplicar de novo (ou num projeto novo), use o Supabase CLI: `supabase db push`. O arquivo `supabase/tarefas/` agenda as rotinas (pg_cron) que chamam `/api/tarefas/*` com o `TAREFAS_SEGREDO`.

## Atualizar

Peça a mudança no Studio da Recr.ia (Meu sistema › Pedir mudança): ela vira um commit neste repositório e um novo deploy. Se preferir mexer no código à mão, edite `recria.config.json` (tema, módulos, oferta) e `app/tema.css` é regenerado pela Recr.ia na próxima mudança.

## Verificar

```
npm run lint
npm run typecheck
npm test
npm run test:sql
npm run build
```
