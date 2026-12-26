import { createRequire } from "node:module";
import path from "node:path";
import { defineConfig } from "vitest/config";

// `server-only` lança fora do React Server: nos testes (Node) ele vira o arquivo vazio do próprio
// pacote, para dar para testar módulos de servidor (registro, dal) sem o Next.
const require = createRequire(import.meta.url);
const serverOnlyVazio = path.join(path.dirname(require.resolve("server-only")), "empty.js");

// Testes unitários (node por padrão; componentes marcam `// @vitest-environment jsdom`).
// Os testes do banco ficam fora daqui: `npm run test:sql` (PGlite).
export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname), "server-only": serverOnlyVazio } },
  test: {
    // `npx vitest run --project sistema` na raiz do monorepo
    name: "sistema",
    environment: "node",
    include: ["**/*.test.{ts,tsx}"],
    exclude: ["node_modules/**", ".next/**", "e2e/**", "supabase/**"],
    setupFiles: ["./vitest.setup.ts"],
  },
});
