// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { definicaoVazia } from "@/lib/automacoes/definicao";
import type { Definicao } from "@/lib/automacoes/tipos";
import type { OpcoesDoEditor } from "@/modulos/automacoes/tipos";

// O editor em etapas monta "Quando entrar em Proposta → esperar 1 dia → criar tarefa" e
// salva ligado; a frase do topo acompanha cada mudança. Sem servidor: as ações são falsas.

type EntradaFalsa = { definicao: Definicao; status: string | null; nome: string };
const salvarAutomacao = vi.fn<(entrada: EntradaFalsa) => Promise<{ ok: true; dados: { id: string; versao: number; status: string } }>>(async () => ({ ok: true, dados: { id: "x", versao: 1, status: "ativa" } }));
vi.mock("@/modulos/automacoes/acoes", () => ({
  salvarAutomacao: (e: EntradaFalsa) => salvarAutomacao(e),
  simular: vi.fn(),
  buscarLeadsParaTeste: vi.fn(async () => []),
}));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { Editor } = await import("./Editor");

const FUNIL = "f0000000-0000-4000-8000-000000000001";
const NOVO = "e0000000-0000-4000-8000-000000000001";
const PROPOSTA = "e0000000-0000-4000-8000-000000000002";
const opcoes: OpcoesDoEditor = {
  funis: [{ id: FUNIL, nome: "Comercial", etapas: [{ id: NOVO, nome: "Novo", tipo: "normal" }, { id: PROPOSTA, nome: "Proposta", tipo: "normal" }] }],
  usuarios: [{ id: "a0000000-0000-4000-8000-0000000000a1", nome: "Ana", ativo: true }],
  origens: ["Site"],
};

afterEach(() => {
  cleanup();
  salvarAutomacao.mockClear();
});

describe("Editor de automação", () => {
  it("cria uma regra de 2 passos e salva ligada", async () => {
    render(<Editor inicial={{ id: null, nome: "", descricao: null, status: "rascunho", versao: null, definicao: definicaoVazia() }} opcoes={opcoes} />);
    const frase = screen.getByTestId("frase-da-automacao");
    expect(frase.textContent).toContain("escolha o gatilho");
    expect((screen.getByRole("button", { name: /Continuar/ }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByText("Lead mudou de coluna"));
    fireEvent.change(screen.getByLabelText("Entrou em"), { target: { value: `id:${PROPOSTA}` } });
    expect(frase.textContent).toBe("Quando um lead entrar em Proposta");
    fireEvent.click(screen.getByRole("button", { name: /Continuar/ }));
    fireEvent.click(screen.getByRole("button", { name: "Pular" }));

    fireEvent.click(screen.getByRole("button", { name: "Esperar" }));
    fireEvent.click(screen.getByRole("button", { name: "Criar tarefa" }));
    fireEvent.change(screen.getByLabelText("Título da tarefa"), { target: { value: "Ligar para {{lead.nome}}" } });
    expect(frase.textContent).toBe("Quando um lead entrar em Proposta → esperar 1 dia → criar tarefa para o responsável");
    expect(screen.getByText(/Como fica:/).parentElement?.textContent).toContain("Ligar para Maria Souza");

    fireEvent.click(screen.getByRole("button", { name: /Continuar/ }));
    fireEvent.change(screen.getByLabelText("Nome da automação"), { target: { value: "Proposta: ligar" } });
    fireEvent.click(screen.getByRole("button", { name: /Salvar e ligar/ }));

    await waitFor(() => expect(salvarAutomacao).toHaveBeenCalledTimes(1));
    const entrada = salvarAutomacao.mock.calls[0]![0];
    expect(entrada.status).toBe("ativa");
    expect(entrada.nome).toBe("Proposta: ligar");
    expect(entrada.definicao.gatilho).toEqual({ tipo: "lead_mudou_coluna", funil_id: null, de: { tipo: "qualquer" }, para: { tipo: "etapas", ids: [PROPOSTA] } });
    expect(entrada.definicao.passos.map((p) => p.tipo)).toEqual(["esperar", "criar_tarefa"]);
    await waitFor(() => expect(push).toHaveBeenCalledWith("/automacoes"));
  });

  it("não deixa ligar sem ação: aponta o que falta na revisão", () => {
    render(
      <Editor
        inicial={{ id: null, nome: "Só gatilho", descricao: null, status: "rascunho", versao: null, definicao: { ...definicaoVazia(), gatilho: { tipo: "lead_criado", funis: [], origens: [] } } }}
        opcoes={opcoes}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Revisar/ }));
    expect(screen.getByRole("alert").textContent).toContain("Adicione pelo menos uma ação");
    expect((screen.getByRole("button", { name: /Salvar e ligar/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});
