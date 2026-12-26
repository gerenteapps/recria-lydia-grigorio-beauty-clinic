import { describe, expect, it } from "vitest";
import "./todos";
import { MANIFESTOS, pode } from "./registro";

// A outra porta de entrada do ciclo (o layout da área logada importa todos.ts antes do registro).
describe("modulos/todos", () => {
  it("entrando por todos.ts o CRM também fica registrado", () => {
    expect(MANIFESTOS.has("crm")).toBe(true);
    expect(pode({ papel: "membro" }, "crm.lead.escrever")).toBe(true);
  });
});
