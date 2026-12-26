import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { usuarioAtual } from "@/lib/auth/sessao";
import { FormularioConvite } from "./Formulario";
import { convitePorToken } from "./acoes";

export const metadata: Metadata = { title: "Convite" };

export default async function PaginaConvite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [convite, logado] = await Promise.all([convitePorToken(token), usuarioAtual()]);

  if (!convite) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="font-titulos text-[26px] leading-tight font-normal tracking-[-0.03em]">
            <h1>Convite inválido ou vencido</h1>
          </CardTitle>
          <CardDescription>Convites valem por 7 dias e só uma vez. Peça um novo a quem administra o sistema.</CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/entrar" className="text-sm inline-flex min-h-11 items-center font-medium text-primario-texto underline underline-offset-4">
            Ir para a tela de entrada
          </Link>
        </CardContent>
      </Card>
    );
  }

  if (logado) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="font-titulos text-[26px] leading-tight font-normal tracking-[-0.03em]">
            <h1>Você já está conectado</h1>
          </CardTitle>
          <CardDescription>
            Este convite é para {convite.email}. Para aceitá-lo, saia da conta atual e abra o link de novo.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3 text-sm">
          <Link href="/" className="inline-flex min-h-11 items-center font-medium text-primario-texto underline underline-offset-4">
            Voltar ao Início
          </Link>
          <form action="/auth/sair" method="post">
            <button type="submit" className="inline-flex min-h-11 items-center font-medium text-primario-texto underline underline-offset-4">
              Sair desta conta
            </button>
          </form>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-titulos text-[26px] leading-tight font-normal tracking-[-0.03em]">
          <h1>Você foi convidado</h1>
        </CardTitle>
        <CardDescription>
          Entre na equipe de {convite.empresa} como {convite.papel === "admin" ? "administrador" : "membro"}. Crie sua senha para começar.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <FormularioConvite token={token} email={convite.email} />
      </CardContent>
    </Card>
  );
}
