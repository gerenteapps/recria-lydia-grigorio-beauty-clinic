import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { exigirUsuario } from "@/lib/auth/sessao";
import { lerConfig } from "@/lib/recria/config";
import { pode } from "@/modulos/registro";
import { PERMISSOES_ASSINATURAS } from "@/modulos/assinaturas";
import { listarAssinaturas, listarPlanos } from "@/modulos/assinaturas/dal";
import { CabecalhoDaPagina } from "@/components/assinaturas/CabecalhoDaPagina";
import { FormularioPlano } from "@/components/assinaturas/FormularioPlano";
import { ListaDePlanos } from "@/components/assinaturas/ListaDePlanos";
import { PrimeiroPlano } from "@/components/assinaturas/PrimeiroPlano";

export const metadata: Metadata = { title: "Planos" };

// /assinaturas/planos · o que a empresa vende. Cada plano vira um produto com ciclo
// (MONTHLY/ANNUALLY) na AbacatePay; criar e desativar é só para admin (a RLS confere de novo).
export default async function PaginaDosPlanos() {
  const usuario = await exigirUsuario();
  const podeEditar = pode(usuario, PERMISSOES_ASSINATURAS.plano);
  const [planos, assinaturas] = await Promise.all([listarPlanos(), listarAssinaturas()]);
  const porPlano = new Map<string, number>();
  for (const a of assinaturas) porPlano.set(a.plano_id, (porPlano.get(a.plano_id) ?? 0) + 1);

  return (
    <div className="flex flex-col gap-6">
      <CabecalhoDaPagina titulo="Planos" texto="O que você vende por assinatura. Para mudar o preço, crie outro plano: quem já assina segue no preço antigo." />
      {planos.length === 0 && podeEditar && lerConfig().oferta && <PrimeiroPlano oferta={lerConfig().oferta} podeCriar />}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_24rem] lg:items-start">
        <ListaDePlanos planos={planos.map((p) => ({ ...p, assinantes: porPlano.get(p.id) ?? 0 }))} podeEditar={podeEditar} />
        {podeEditar && (
          <Card>
            <CardHeader>
              <CardTitle>Novo plano</CardTitle>
              <CardDescription>Mínimo de R$ 1,00. A cobrança se repete sozinha a cada mês ou ano.</CardDescription>
            </CardHeader>
            <CardContent>
              <FormularioPlano />
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
