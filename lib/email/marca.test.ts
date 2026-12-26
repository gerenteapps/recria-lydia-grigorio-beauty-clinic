import { afterEach, describe, expect, it, vi } from "vitest";

const config = vi.hoisted(() => ({
  atual: { nome: "Estúdio <Alma>", gerado_em: "2026-12-06T12:00:00.000Z", logo: { modo: "arquivo", caminho: "/logo.svg", caminho_email: "/logo-email.png" } as Record<string, unknown> },
}));
vi.mock("@/lib/recria/config", () => ({ lerConfig: () => config.atual }));

import { cabecalhoDoEmail } from "./marca";

describe("cabecalhoDoEmail", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("com endereço público e PNG da logo: <img> com URL absoluta, nome no alt e versão da geração", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://alma.exemplo.com.br/");
    const html = cabecalhoDoEmail();
    expect(html).toContain('src="https://alma.exemplo.com.br/logo-email.png?v=2026-12-06T12%3A00%3A00.000Z"');
    expect(html).toContain('alt="Estúdio &lt;Alma&gt;"');
    expect(html).toContain('height="48"');
  });

  it("sem endereço público (ou localhost, ou o marcador do .env.example): o nome em texto", () => {
    for (const valor of ["", "http://localhost:3500", "https://SEU-DOMINIO.vercel.app"]) {
      vi.stubEnv("NEXT_PUBLIC_SITE_URL", valor);
      const html = cabecalhoDoEmail();
      expect(html).not.toContain("<img");
      expect(html).toContain(">Estúdio &lt;Alma&gt;</p>");
    }
  });

  it("logo em texto (sem PNG): o nome em texto", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://alma.exemplo.com.br");
    config.atual = { ...config.atual, logo: { modo: "texto", texto: "Alma" } };
    expect(cabecalhoDoEmail()).not.toContain("<img");
  });
});
