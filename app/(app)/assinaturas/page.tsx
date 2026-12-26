import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { exigirUsuario } from "@/lib/auth/sessao";
import { estadoDaIntegracao } from "@/lib/abacatepay/estado";
import { lerConfig } from "@/lib/recria/config";
import { plural } from "@/lib/utils";
import { pode } from "@/modulos/registro";
import { PERMISSOES_ASSINATURAS } from "@/modulos/assinaturas";
import { eventosRecentes, listarAssinaturas, listarPlanos, mrr, receitaDoMes } from "@/modulos/assinaturas/dal";
import { AvisoDaIntegracao } from "@/components/assinaturas/AvisoDaIntegracao";
import { CabecalhoDaPagina } from "@/components/assinaturas/CabecalhoDaPagina";
import { CartaoMrr } from "@/components/assinaturas/CartaoMrr";
import { EventosRecebidos } from "@/components/assinaturas/EventosRecebidos";
import { PrimeiroPlano } from "@/components/assinaturas/PrimeiroPlano";
import { TabelaDeAssinantes } from "@/components/assinaturas/TabelaDeAssinantes";

export const metadata: Metadata = { title: "Assinaturas" };

// /assinaturas · MRR, assinantes com pílulas e os últimos avisos da AbacatePay. No 1º acesso
// (sem plano), oferece criar o plano da oferta do recria.config.json.
export default async function PaginaDasAssinaturas() {
  const [usuario, planos, assinaturas, resumo, receita, eventos] = await Promise.all([exigirUsuario(), listarPlanos(), listarAssinaturas(), mrr(), receitaDoMes(), eventosRecentes(10)]);
  const podeCobrar = pode(usuario, PERMISSOES_ASSINATURAS.assinatura) && planos.some((p) => p.ativo);
  const ativas = assinaturas.filter((a) => a.status === "ativa").length;

  return (
    <div className="flex flex-col gap-6">
      <CabecalhoDaPagina
        titulo="Receita que se repete"
        texto={assinaturas.length ? `${plural(ativas, "ativa", "ativas")} de ${plural(assinaturas.length, "assinatura", "assinaturas")}` : "Planos, cobrança por PIX e cartão e acesso liberado sozinho."}
        acao={
          podeCobrar ? (
            <Button className="h-11" render={<Link href="/assinaturas/nova" />}>
              <Plus aria-hidden /> Nova assinatura
            </Button>
          ) : undefined
        }
      />
      <AvisoDaIntegracao estado={estadoDaIntegracao()} />
      {planos.length === 0 && <PrimeiroPlano oferta={lerConfig().oferta} podeCriar={pode(usuario, PERMISSOES_ASSINATURAS.plano)} />}
      <CartaoMrr mrr={resumo} receitaDoMes={receita} />
      <section aria-label="Assinantes" className="flex flex-col gap-2">
        <TabelaDeAssinantes assinaturas={assinaturas} podeCancelar={pode(usuario, PERMISSOES_ASSINATURAS.cancelar)} podeCobrar={podeCobrar} />
      </section>
      <EventosRecebidos eventos={eventos} />
    </div>
  );
}
