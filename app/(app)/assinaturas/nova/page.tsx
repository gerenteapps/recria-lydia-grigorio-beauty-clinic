import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Button } from "@/components/ui/button";
import { EstadoVazio } from "@/components/layout/EstadoVazio";
import { exigirUsuario } from "@/lib/auth/sessao";
import { clienteAbacatePay, SEM_CHAVE } from "@/lib/abacatepay/fabrica";
import { estadoDaIntegracao } from "@/lib/abacatepay/estado";
import { lerConfig } from "@/lib/recria/config";
import { pode } from "@/modulos/registro";
import { PERMISSOES_ASSINATURAS } from "@/modulos/assinaturas";
import { leadPorId, listarClientes, listarPlanos } from "@/modulos/assinaturas/dal";
import { AvisoDaIntegracao } from "@/components/assinaturas/AvisoDaIntegracao";
import { CabecalhoDaPagina } from "@/components/assinaturas/CabecalhoDaPagina";
import { NovaAssinatura } from "@/components/assinaturas/NovaAssinatura";
import { PrimeiroPlano } from "@/components/assinaturas/PrimeiroPlano";

export const metadata: Metadata = { title: "Nova assinatura" };

// /assinaturas/nova?cliente=<id>|lead=<id> · cliente + plano → link do checkout da AbacatePay.
function primeiro(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export default async function PaginaNovaAssinatura({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const usuario = await exigirUsuario();
  const params = await searchParams;
  const cabecalho = <CabecalhoDaPagina titulo="Nova assinatura" texto="Escolha quem paga e o plano. O link sai na hora, com PIX e cartão." />;

  if (!pode(usuario, PERMISSOES_ASSINATURAS.assinatura)) {
    return (
      <div className="flex flex-col gap-6">
        {cabecalho}
        <EstadoVazio icone="lock" titulo="Sem permissão para cobrar" texto="Peça a um admin para liberar a criação de assinaturas." />
      </div>
    );
  }

  const leadId = primeiro(params.lead);
  const [planos, clientes, lead] = await Promise.all([listarPlanos(), listarClientes(), leadId ? leadPorId(leadId) : Promise.resolve(null)]);
  const ativos = planos.filter((p) => p.ativo);

  if (ativos.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        {cabecalho}
        {planos.length === 0 ? (
          <PrimeiroPlano oferta={lerConfig().oferta} podeCriar={pode(usuario, PERMISSOES_ASSINATURAS.plano)} />
        ) : (
          <EstadoVazio
            icone="package"
            titulo="Nenhum plano ativo"
            texto="Ative um plano para poder cobrar."
            acao={
              <Button variant="outline" className="h-11" render={<Link href="/assinaturas/planos" />}>
                Ver planos
              </Button>
            }
          />
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      {cabecalho}
      <AvisoDaIntegracao estado={estadoDaIntegracao()} />
      <NovaAssinatura
        planos={ativos.map((p) => ({ id: p.id, nome: p.nome, descricao: p.descricao, preco_centavos: p.preco_centavos, periodicidade: p.periodicidade }))}
        clientes={clientes.map((c) => ({ id: c.id, nome: c.nome, email: c.email }))}
        clienteInicialId={primeiro(params.cliente) ?? null}
        leadInicial={lead}
        bloqueio={clienteAbacatePay() ? null : SEM_CHAVE}
      />
    </div>
  );
}
