import Link from "@/components/ui/link";
import { Icone } from "@/components/layout/Icone";
import { EstadoVazio } from "@/components/layout/EstadoVazio";
import { buttonVariants } from "@/components/ui/button";
import type { ModeloDeAutomacao } from "@/modulos/automacoes/modelos";
import { CartaoDaAutomacao, type DadosDoCartao } from "./CartaoDaAutomacao";

// A lista de /automacoes: um cartão "Quando X → Faça Y" por automação e, embaixo (ou no
// lugar do vazio), a galeria dos modelos prontos.
export function ListaDeAutomacoes({ automacoes, modelos, podeEditar }: { automacoes: DadosDoCartao[]; modelos: ModeloDeAutomacao[]; podeEditar: boolean }) {
  return (
    <div className="flex flex-col gap-6">
      {automacoes.length === 0 ? (
        <EstadoVazio
          icone="workflow"
          titulo="Nenhuma automação ainda"
          texto={podeEditar ? "Comece por um modelo pronto ou monte a sua: quando algo acontece, o sistema avisa, cria tarefa ou move o lead." : "Quando o admin criar uma automação, ela aparece aqui."}
          acao={
            podeEditar ? (
              <Link href="/automacoes/nova" className={buttonVariants()}>
                <Icone nome="plus" /> Nova automação
              </Link>
            ) : undefined
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2" aria-label="Automações">
          {automacoes.map((a) => (
            <li key={a.id}>
              <CartaoDaAutomacao automacao={a} podeEditar={podeEditar} />
            </li>
          ))}
        </ul>
      )}

      {podeEditar && modelos.length > 0 && (
        <section aria-labelledby="titulo-modelos" className="flex flex-col gap-3">
          <h2 id="titulo-modelos" className="font-titulos text-h3">
            Modelos prontos
          </h2>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {modelos.map((m) => (
              <li key={m.id}>
                <Link
                  href={`/automacoes/nova?modelo=${m.id}`}
                  className="respiro-cartao-compacto flex h-full min-h-11 items-start gap-3 rounded-cartao border bg-card transition-colors duration-(--dur-1) hover:bg-superficie-2 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-primario/15 text-primario-texto">
                    <Icone nome={m.icone} className="size-4" />
                  </span>
                  <span className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium">{m.nome}</span>
                    <span className="text-pequeno text-muted-foreground">{m.descricao}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
