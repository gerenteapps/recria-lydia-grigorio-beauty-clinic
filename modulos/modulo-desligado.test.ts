import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ConfigDoSistema } from "@/lib/recria/tipos";

// Critério do sistema gerado (docs/UX.md §4.6 e §7): módulo fora do recria.config.json → a rota
// dá 404. O config entra no build por import estático, então o e2e (um build só) não consegue
// desligar um módulo; aqui o layout de cada módulo roda com o config trocado.

const estado = vi.hoisted(() => ({ modulos: ["crm", "agenda", "atividades", "automacoes", "assinaturas"] as string[] }));

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

vi.mock("@/lib/recria/config", async (original) => {
  const real = await original<typeof import("@/lib/recria/config")>();
  return { ...real, lerConfig: (): ConfigDoSistema => ({ ...real.lerConfig(), modulos: estado.modulos as ConfigDoSistema["modulos"] }) };
});

const LAYOUTS = {
  agenda: () => import("@/app/(app)/agenda/layout"),
  atividades: () => import("@/app/(app)/atividades/layout"),
  automacoes: () => import("@/app/(app)/automacoes/layout"),
  assinaturas: () => import("@/app/(app)/assinaturas/layout"),
} as const;

describe("módulo desligado no recria.config.json → 404", () => {
  beforeEach(() => {
    estado.modulos = ["crm", "agenda", "atividades", "automacoes", "assinaturas"];
  });

  for (const [id, carregar] of Object.entries(LAYOUTS)) {
    it(`/${id}: ligado renderiza; desligado chama notFound()`, async () => {
      const { default: Layout } = await carregar();
      await expect(Promise.resolve(Layout({ children: null }))).resolves.toBeTruthy();
      estado.modulos = estado.modulos.filter((m) => m !== id);
      await expect(Promise.resolve().then(() => Layout({ children: null }))).rejects.toThrow("NEXT_NOT_FOUND");
    });
  }

  it("todos dependem do CRM: sem o CRM no config, /agenda também é 404", async () => {
    const { default: Layout } = await LAYOUTS.agenda();
    estado.modulos = ["agenda"];
    await expect(Promise.resolve().then(() => Layout({ children: null }))).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
