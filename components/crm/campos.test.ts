import { describe, expect, it } from "vitest";
import { comParametros } from "./campos";

describe("comParametros", () => {
  it("troca, acrescenta e apaga parâmetros mantendo os outros", () => {
    expect(comParametros("/crm", new URLSearchParams("funil=f1&q=ana"), { lead: "l1" })).toBe("/crm?funil=f1&q=ana&lead=l1");
    expect(comParametros("/crm", new URLSearchParams("lead=l1&q=ana"), { lead: null })).toBe("/crm?q=ana");
    expect(comParametros("/crm/leads", { status: "ganho", vazio: undefined }, { q: "" })).toBe("/crm/leads?status=ganho");
    expect(comParametros("/crm", {}, { lead: null })).toBe("/crm");
  });
});
