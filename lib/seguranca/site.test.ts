import { afterEach, describe, expect, it, vi } from "vitest";
import { caminhoSeguro, seloLigado, urlDoSite } from "./site";

describe("caminhoSeguro", () => {
  it("aceita caminhos internos com busca", () => {
    expect(caminhoSeguro("/crm")).toBe("/crm");
    expect(caminhoSeguro("/configuracoes/conta?redefinir=1")).toBe("/configuracoes/conta?redefinir=1");
  });

  it("recusa externos, protocolo relativo e caracteres de controle", () => {
    for (const ruim of ["https://mal.com", "//mal.com", "/\\mal.com", "/\t/mal.com", "javascript:alert(1)", "crm", "/ crm"]) expect(caminhoSeguro(ruim)).toBe("/");
    expect(caminhoSeguro(null, "/entrar")).toBe("/entrar");
  });
});

describe("urlDoSite e selo", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("usa NEXT_PUBLIC_SITE_URL sem barra no fim; senão o host do pedido", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://bemviver.vercel.app/");
    expect(urlDoSite()).toBe("https://bemviver.vercel.app");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    const cabecalhos = new Headers({ host: "localhost:3500" });
    expect(urlDoSite(cabecalhos)).toBe("http://localhost:3500");
    expect(urlDoSite(new Headers({ "x-forwarded-host": "app.exemplo.com", "x-forwarded-proto": "https" }))).toBe("https://app.exemplo.com");
  });

  it("selo ligado por padrão; RECRIA_SELO=0 esconde", () => {
    vi.stubEnv("RECRIA_SELO", "");
    expect(seloLigado()).toBe(true);
    vi.stubEnv("RECRIA_SELO", "0");
    expect(seloLigado()).toBe(false);
  });
});
