import { describe, expect, it } from "vitest";
import padrao from "@/recria.config.json";
import { lerConfig, moduloLigado, temaInicial } from "./config";
import { ConfigDoSistemaSchema } from "./tipos";

describe("recria.config.json", () => {
  it("o padrão do template passa no contrato e liga o CRM", () => {
    expect(ConfigDoSistemaSchema.safeParse(padrao).success).toBe(true);
    const config = lerConfig();
    expect(config.modulos).toContain("crm");
    expect(moduloLigado("crm")).toBe(true);
    expect(["dark", "light"]).toContain(temaInicial());
  });

  it("recusa config fora do contrato com mensagem do campo", () => {
    const r = ConfigDoSistemaSchema.safeParse({ ...padrao, modulos: ["crm", "estoque"] });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path.join(".")).toBe("modulos.1");
  });
});
