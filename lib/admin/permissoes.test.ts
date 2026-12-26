import { describe, expect, it } from "vitest";
import { catalogoDePermissoes, linhaParaGravar, permissoesEfetivas, rotuloDaPermissao } from "./permissoes";

const MODULOS = [
  { id: "crm", nome: "CRM", permissoes: { "crm.lead.ler": ["admin", "membro"], "crm.lead.apagar": ["admin"] } },
  { id: "agenda", nome: "Agenda", permissoes: { "agenda.regra.escrever": ["admin"] } },
] as const;

describe("catálogo de permissões da Administração", () => {
  it("lista as permissões dos módulos ligados com o rótulo e o padrão do membro", () => {
    const c = catalogoDePermissoes(MODULOS as never);
    expect(c.map((p) => p.permissao)).toEqual(["crm.lead.ler", "crm.lead.apagar", "agenda.regra.escrever"]);
    expect(c[0]).toMatchObject({ moduloNome: "CRM", rotulo: "Ver leads", padraoDoMembro: true });
    expect(c[1]).toMatchObject({ rotulo: "Apagar leads", padraoDoMembro: false });
    expect(rotuloDaPermissao("x.coisa_nova.fazer")).toBe("coisa nova fazer");
  });
  it("as linhas da pessoa trocam o padrão; o que é igual ao padrão não vira linha", () => {
    const c = catalogoDePermissoes(MODULOS as never);
    const efetivas = permissoesEfetivas(c, [{ usuario_id: "u1", permissao: "crm.lead.apagar", concedida: true }, { usuario_id: "u1", permissao: "crm.lead.ler", concedida: false }, { usuario_id: "u2", permissao: "crm.lead.apagar", concedida: true }], "u1");
    expect(efetivas).toEqual({ "crm.lead.ler": false, "crm.lead.apagar": true, "agenda.regra.escrever": false });
    expect(linhaParaGravar(c, "crm.lead.apagar", true)).toBe(true);
    expect(linhaParaGravar(c, "crm.lead.apagar", false)).toBeNull();
    expect(linhaParaGravar(c, "crm.lead.ler", false)).toBe(false);
    expect(linhaParaGravar(c, "nao.existe", true)).toBeNull();
  });
});
