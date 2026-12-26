import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { notFound } from "next/navigation";
import { FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { exigirUsuario } from "@/lib/auth/sessao";
import { modoDeEnsaio } from "@/lib/abacatepay/estado";
import { assinaturaPorCheckout } from "@/modulos/assinaturas/dal";
import { precoDoPlano } from "@/modulos/assinaturas/status";
import { PilulaDeStatus } from "@/components/assinaturas/PilulaDeStatus";
import { SimularPagamento } from "@/components/assinaturas/SimularPagamento";

export const metadata: Metadata = { title: "Checkout de ensaio" };

// /assinaturas/ensaio/[bill] · o "checkout" do ABACATEPAY_MODO=ensaio. Fora do ensaio, 404.
// "Simular pagamento" manda um subscription.completed assinado para o próprio webhook.
export default async function PaginaDoCheckoutDeEnsaio({ params }: { params: Promise<{ bill: string }> }) {
  if (!modoDeEnsaio()) notFound();
  await exigirUsuario();
  const { bill } = await params;
  if (!/^bill_ensaio_[0-9a-f]{12}$/.test(bill)) notFound();
  const assinatura = await assinaturaPorCheckout(bill);
  if (!assinatura) notFound();

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FlaskConical aria-hidden className="size-4 text-info" /> Checkout de ensaio
          </CardTitle>
          <CardDescription>Nenhuma cobrança real acontece aqui. Com a chave da AbacatePay, este é o checkout dela, com PIX e cartão.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Cliente</dt>
            <dd className="truncate font-medium">{assinatura.cliente?.nome ?? "Cliente"}</dd>
            <dt className="text-muted-foreground">Plano</dt>
            <dd className="font-medium">{assinatura.plano?.nome ?? "Plano"}</dd>
            <dt className="text-muted-foreground">Valor</dt>
            <dd className="font-medium tabular-nums">{assinatura.plano ? precoDoPlano(assinatura.plano) : "—"}</dd>
            <dt className="text-muted-foreground">Situação</dt>
            <dd>
              <PilulaDeStatus tipo="assinatura" status={assinatura.status} />
            </dd>
          </dl>
          {assinatura.status === "pendente" ? (
            <SimularPagamento checkoutId={bill} />
          ) : (
            <p className="text-sm text-muted-foreground">Este checkout já foi pago. Cada renovação real chega pela AbacatePay.</p>
          )}
          <Button variant="ghost" className="h-11" render={<Link href="/assinaturas" />}>
            Voltar para Assinaturas
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
