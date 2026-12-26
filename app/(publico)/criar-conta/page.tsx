import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Entrada por convite" };

// Não há cadastro aberto (docs/SEGURANCA.md, C1): toda conta nasce de um convite. O dono recebe o
// dele na publicação; a equipe, em Administração › Usuários. O banco recusa conta sem convite
// (fn_novo_usuario_auth, 0008). A rota fica para links antigos e explica o caminho.
export default function PaginaCriarConta() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-titulos text-[26px] leading-tight font-normal tracking-[-0.03em]">
          <h1>Entrada só por convite</h1>
        </CardTitle>
        <CardDescription>Peça o link de convite a quem administra o sistema.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm text-muted-foreground">
        <p>
          Ninguém cria conta sozinho neste sistema. Quem administra cria o acesso em Administração › Usuários (com senha, ou um link de convite) e manda por e-mail ou WhatsApp. O link vale por 7 dias e
          só uma vez.
        </p>
        <p>Recebeu o link? Abra-o neste navegador para criar sua senha e entrar.</p>
        <p>
          Já tem conta?{" "}
          <Link href="/entrar" className="inline-flex min-h-6 items-center font-medium text-primario-texto underline underline-offset-4">
            Entrar
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
