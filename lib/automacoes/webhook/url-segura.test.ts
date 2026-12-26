import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { analisarUrl, CODIGO_IP_BLOQUEADO, criarLookupConferido, fetchComIpConferido, ipPrivado, urlPermitida, type ResolverDeNomes } from "./url-segura";

afterEach(() => {
  delete process.env.WEBHOOKS_PERMITIR_LOCAL;
});

describe("ipPrivado (BlockList)", () => {
  it("bloqueia faixas privadas, reservadas, multicast e o IPv4 escondido em IPv6 em qualquer forma", () => {
    for (const ip of [
      "10.1.2.3", "127.0.0.1", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0",
      "192.0.0.8", "198.18.0.1", "198.19.255.255", "224.0.0.1", "239.255.255.250", "240.0.0.1", "255.255.255.255",
      "::", "::1", "fd00::1", "fc00::1", "fe80::1", "fe80::1%en0", "ff02::1", "2001:db8::1", "2002:7f00:1::1",
      "::ffff:10.0.0.1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:a9fe:a9fe", "::ffff:0:7f00:1", "::7f00:1", "::127.0.0.1",
      "64:ff9b::a9fe:a9fe", "64:ff9b::7f00:1",
    ]) {
      expect(ipPrivado(ip), ip).toBe(true);
    }
    for (const ip of ["8.8.8.8", "93.184.216.34", "172.32.0.1", "198.20.0.1", "2606:4700::1111", "2001:4860:4860::8888", "::ffff:8.8.8.8"]) expect(ipPrivado(ip), ip).toBe(false);
    expect(ipPrivado("nao-e-ip")).toBe(true);
  });
});

describe("analisarUrl (SSRF, sem rede)", () => {
  it("só https público, sem credenciais, sem hosts internos", () => {
    expect(analisarUrl("https://hooks.exemplo.com/a").ok).toBe(true);
    expect(analisarUrl("http://hooks.exemplo.com/a")).toEqual({ ok: false, motivo: "só https" });
    expect(analisarUrl("https://u:p@hooks.exemplo.com")).toEqual({ ok: false, motivo: "URL com usuário e senha" });
    expect(analisarUrl("https://localhost/x")).toEqual({ ok: false, motivo: "host interno" });
    expect(analisarUrl("https://metadata.google.internal/")).toEqual({ ok: false, motivo: "host interno" });
    expect(analisarUrl("https://169.254.169.254/latest")).toEqual({ ok: false, motivo: "IP privado" });
    expect(analisarUrl("https://[::1]/")).toEqual({ ok: false, motivo: "IP privado" });
    expect(analisarUrl("nada")).toEqual({ ok: false, motivo: "URL inválida" });
  });
  it("recusa IP literal privado em qualquer forma (casos da §4.3 de docs/SEGURANCA.md)", () => {
    for (const url of [
      "https://[::ffff:127.0.0.1]/", "https://[::ffff:7f00:1]/", "https://[::ffff:a9fe:a9fe]/", "https://[::ffff:169.254.169.254]/latest/meta-data/",
      "https://[64:ff9b::a9fe:a9fe]/", "https://198.18.0.1/", "https://[::ffff:0:7f00:1]/", "https://[::127.0.0.1]/", "https://[0:0:0:0:0:ffff:7f00:1]/",
      "https://2130706433/", "https://0x7f.1/", "https://127.1/", "https://224.0.0.1/", "https://240.0.0.1/", "https://[fe80::1]/", "https://[fc00::1]/",
    ]) {
      expect(analisarUrl(url), url).toEqual({ ok: false, motivo: "IP privado" });
    }
    expect(analisarUrl("https://93.184.216.34/").ok).toBe(true);
    expect(analisarUrl("https://[2606:4700::1111]/").ok).toBe(true);
  });
  it("WEBHOOKS_PERMITIR_LOCAL=1 libera http://localhost (só dev/e2e)", () => {
    process.env.WEBHOOKS_PERMITIR_LOCAL = "1";
    expect(analisarUrl("http://localhost:3601/receptor").ok).toBe(true);
  });
});

describe("urlPermitida (DNS injetado)", () => {
  it("recusa host que resolve para IP privado (em qualquer dos endereços) e DNS sem resposta; aceita público", async () => {
    expect(await urlPermitida("https://interno.exemplo.com/", async () => [{ address: "10.0.0.5" }])).toEqual({ ok: false, motivo: "o host resolve para um IP privado" });
    expect(await urlPermitida("https://misto.exemplo.com/", async () => [{ address: "104.16.0.1" }, { address: "::ffff:7f00:1" }])).toEqual({ ok: false, motivo: "o host resolve para um IP privado" });
    expect(await urlPermitida("https://nat64.exemplo.com/", async () => [{ address: "64:ff9b::a9fe:a9fe" }])).toEqual({ ok: false, motivo: "o host resolve para um IP privado" });
    expect(await urlPermitida("https://sumiu.exemplo.com/", async () => [])).toEqual({ ok: false, motivo: "DNS sem resposta" });
    expect(await urlPermitida("https://quebrado.exemplo.com/", async () => { throw new Error("ENOTFOUND"); })).toEqual({ ok: false, motivo: "DNS não resolveu o host" });
    expect((await urlPermitida("https://hooks.exemplo.com/", async () => [{ address: "104.16.0.1" }])).ok).toBe(true);
    expect((await urlPermitida("https://8.8.8.8/", async () => { throw new Error("não devia resolver IP"); })).ok).toBe(true);
  });
});

describe("lookupConferido (o IP conferido é o IP da conexão)", () => {
  type Resposta = { erro: NodeJS.ErrnoException | null; endereco: unknown; familia?: number };
  const resolverCom = (enderecos: { address: string; family: number }[]): ResolverDeNomes => (_host, retorno) => retorno(null, enderecos);
  const chamar = (resolver: ResolverDeNomes, opcoes: Parameters<ReturnType<typeof criarLookupConferido>>[1]) =>
    new Promise<Resposta>((ok) => criarLookupConferido(resolver)("hooks.exemplo.com", opcoes, (erro, endereco, familia) => ok({ erro, endereco, familia })));

  it("recusa na conexão se qualquer endereço for bloqueado (DNS que troca de resposta depois da conferência)", async () => {
    const r = await chamar(resolverCom([{ address: "104.16.0.1", family: 4 }, { address: "127.0.0.1", family: 4 }]), { all: true });
    expect(r.erro?.code).toBe(CODIGO_IP_BLOQUEADO);
    expect((await chamar(resolverCom([{ address: "::ffff:a9fe:a9fe", family: 6 }]), {})).erro?.code).toBe(CODIGO_IP_BLOQUEADO);
  });
  it("devolve os endereços públicos nas duas formas do retorno (all e um só, com família)", async () => {
    const publicos = resolverCom([{ address: "104.16.0.1", family: 4 }, { address: "2606:4700::1111", family: 6 }]);
    expect(await chamar(publicos, { all: true })).toMatchObject({ erro: null, endereco: [{ address: "104.16.0.1", family: 4 }, { address: "2606:4700::1111", family: 6 }] });
    expect(await chamar(publicos, {})).toMatchObject({ erro: null, endereco: "104.16.0.1", familia: 4 });
    expect(await chamar(publicos, { family: 6 })).toMatchObject({ erro: null, endereco: "2606:4700::1111", familia: 6 });
  });
});

describe("fetchComIpConferido (o fetch do motor)", () => {
  it("só https e nunca IP literal bloqueado", async () => {
    await expect(fetchComIpConferido("http://hooks.exemplo.com/")).rejects.toThrow("só https");
    await expect(fetchComIpConferido("https://[::ffff:7f00:1]/", { method: "POST", body: "{}" })).rejects.toMatchObject({ code: CODIGO_IP_BLOQUEADO });
  });
  it("recusa na conexão um nome que resolve para loopback (https://localhost)", async () => {
    await expect(fetchComIpConferido("https://localhost:9/", { method: "POST", body: "{}" })).rejects.toMatchObject({ code: CODIGO_IP_BLOQUEADO });
  });
  it("com WEBHOOKS_PERMITIR_LOCAL=1: entrega o corpo e devolve o 302 sem seguir o redirecionamento", async () => {
    process.env.WEBHOOKS_PERMITIR_LOCAL = "1";
    let recebido = "";
    let pedidos = 0;
    const servidor = createServer((req, res) => {
      pedidos += 1;
      let corpo = "";
      req.on("data", (parte) => (corpo += parte));
      req.on("end", () => {
        recebido = corpo;
        res.writeHead(302, { location: "http://169.254.169.254/latest/meta-data/" });
        res.end("vai para os metadados");
      });
    });
    await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
    try {
      const { port } = servidor.address() as AddressInfo;
      const r = await fetchComIpConferido(`http://127.0.0.1:${port}/receptor`, { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"a":1}' });
      expect(r.status).toBe(302);
      expect(recebido).toBe('{"a":1}');
      expect(pedidos).toBe(1);
    } finally {
      await new Promise((ok) => servidor.close(ok));
    }
  });
});
