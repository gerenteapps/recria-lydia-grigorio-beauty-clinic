import { describe, expect, it } from "vitest";
import { validarSenha } from "@/lib/auth/senha";
import { TAMANHO_DA_SENHA_TEMPORARIA, gerarSenhaTemporaria } from "./senha";

describe("senha temporária", () => {
  it("tem 12 caracteres legíveis, com maiúscula, número e minúscula, e passa nas regras da senha", () => {
    for (let i = 0; i < 50; i++) {
      const senha = gerarSenhaTemporaria();
      expect(senha).toHaveLength(TAMANHO_DA_SENHA_TEMPORARIA);
      expect(senha).toMatch(/^[abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789]+$/);
      expect(senha).toMatch(/[A-Z]/);
      expect(senha).toMatch(/[0-9]/);
      expect(senha).toMatch(/[a-z]/);
      expect(validarSenha(senha, "ana@exemplo.com")).toBeNull();
    }
  });
  it("é determinística com o sorteio injetado e nunca repete entre chamadas reais", () => {
    const fixa = gerarSenhaTemporaria(() => 0);
    expect(fixa).toBe(gerarSenhaTemporaria(() => 0));
    expect(gerarSenhaTemporaria()).not.toBe(gerarSenhaTemporaria());
  });
});
