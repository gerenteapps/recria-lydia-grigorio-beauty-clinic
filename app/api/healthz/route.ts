// Saúde do processo: usado pela Vercel/Playwright/smoke e pela publicação da Recr.ia (a URL
// publicada precisa responder 200 aqui). Não toca no banco.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({
    ok: true,
    versao: process.env.npm_package_version ?? "0.1.0",
    commit: process.env.VERCEL_GIT_COMMIT_SHA || process.env.GIT_SHA || null,
    hora: new Date().toISOString(),
  });
}
