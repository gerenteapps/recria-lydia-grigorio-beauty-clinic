import { describe, expect, it } from "vitest";
import { limiteDoAuth, motivoDoCadastro, segundosDaUrl, textoDaEspera } from "./erros";
import { validarSenha } from "./senha";

describe("erros do Auth", () => {
  it("o gatilho sem convite vira 'so_convite' (o GoTrue devolve erro genérico)", () => {
    expect(motivoDoCadastro({ message: "Database error saving new user", status: 500 })).toBe("so_convite");
    expect(motivoDoCadastro({ message: "Database error creating new user", status: 500 })).toBe("so_convite");
    expect(motivoDoCadastro({ code: "unexpected_failure" })).toBe("so_convite");
    expect(motivoDoCadastro({ code: "user_already_exists", message: "User already registered" })).toBe("ja_cadastrado");
    expect(motivoDoCadastro({ code: "email_exists", message: "A user with this email address has already been registered" })).toBe("ja_cadastrado");
    expect(motivoDoCadastro({ status: 429, message: "rate limit" })).toBe("limite");
    expect(motivoDoCadastro(null)).toBeNull();
  });

  it("limite do Auth: intervalo com segundos, envio e pedidos", () => {
    expect(limiteDoAuth({ status: 429, message: "For security purposes, you can only request this after 42 seconds." })).toEqual({ tipo: "intervalo", segundos: 42 });
    expect(limiteDoAuth({ code: "over_email_send_rate_limit", message: "email rate limit exceeded" })).toEqual({ tipo: "envio", segundos: null });
    expect(limiteDoAuth({ status: 400, message: "Invalid login credentials" })).toBeNull();
  });

  it("espera em texto e segundos da URL", () => {
    expect(textoDaEspera(1)).toBe("1 segundo");
    expect(textoDaEspera(90)).toBe("2 minutos");
    expect(segundosDaUrl("30")).toBe(30);
    expect(segundosDaUrl("abc")).toBeNull();
    expect(segundosDaUrl("99999")).toBe(3600);
  });
});

describe("senha", () => {
  it("regras", () => {
    expect(validarSenha("curta")).toBe("curta");
    expect(validarSenha("        ")).toBe("espacos");
    expect(validarSenha("12345678")).toBe("comum");
    expect(validarSenha("ana@ex.com", "ana@ex.com")).toBe("igual_email");
    expect(validarSenha("uma frase boa 2026", "ana@ex.com")).toBeNull();
  });
});
