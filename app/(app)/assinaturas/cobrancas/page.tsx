import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { X } from "lucide-react";
import { exigirUsuario } from "@/lib/auth/sessao";
import { moeda } from "@/lib/utils";
import { listarCobrancas, receitaDoMes } from "@/modulos/assinaturas/dal";
import { CabecalhoDaPagina } from "@/components/assinaturas/CabecalhoDaPagina";
import { ListaDeCobrancas } from "@/components/assinaturas/ListaDeCobrancas";

export const metadata: Metadata = { title: "Cobranças" };

// /assinaturas/cobrancas · cada pagamento ou tentativa que a AbacatePay avisou (as 200 últimas).
// ?status=pendente é o "Cobranças pendentes" do Início: só as pendentes e as vencidas.
export default async function PaginaDasCobrancas({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await exigirUsuario();
  const sp = await searchParams;
  const soPendentes = (Array.isArray(sp.status) ? sp.status[0] : sp.status) === "pendente";
  const [cobrancas, receita] = await Promise.all([listarCobrancas(200), receitaDoMes()]);
  const conta = (status: string[]) => cobrancas.filter((c) => status.includes(c.status)).length;
  const pendentes = conta(["pendente", "vencida"]);
  const lista = soPendentes ? cobrancas.filter((c) => c.status === "pendente" || c.status === "vencida") : cobrancas;
  return (
    <div className="flex flex-col gap-6">
      <CabecalhoDaPagina
        titulo="Cobranças"
        texto={`Recebido este mês: ${moeda(receita)}`}
        contadores={[
          { rotulo: "Pagas", valor: conta(["paga"]), tom: conta(["paga"]) > 0 ? "sucesso" : undefined },
          { rotulo: "Pendentes", valor: conta(["pendente"]), tom: conta(["pendente"]) > 0 ? "aviso" : undefined },
          { rotulo: "Vencidas", valor: conta(["vencida"]), tom: conta(["vencida"]) > 0 ? "erro" : undefined },
        ]}
      />
      {soPendentes && (
        <p className="-mt-2 flex">
          <span className="inline-flex h-8 items-center gap-2 rounded-chip border border-destaque-suave-borda bg-destaque-suave px-3 text-[13px] font-medium text-texto">
            Só as pendentes e vencidas ({pendentes})
            <Link href="/assinaturas/cobrancas" aria-label="Mostrar todas as cobranças" className="-mr-1 grid size-6 place-items-center rounded-chip text-texto-secundario hover:bg-superficie hover:text-texto">
              <X className="size-3.5" aria-hidden />
            </Link>
          </span>
        </p>
      )}
      <ListaDeCobrancas cobrancas={lista} />
    </div>
  );
}
