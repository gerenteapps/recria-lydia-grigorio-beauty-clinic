import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { BotaoEnviar } from "@/components/layout/BotaoEnviar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { segundosDaUrl, TEXTOS, textoDaEspera } from "@/lib/auth/erros";
import { caminhoSeguro } from "@/lib/seguranca/site";
import { BotaoReenviar } from "./BotaoReenviar";
import { confirmarCodigo, entrarComSenha, pedirLink, pedirRedefinicao } from "./acoes";

export const metadata: Metadata = { title: "Entrar" };

const MODOS = ["link", "senha", "esqueci"] as const;
type Modo = (typeof MODOS)[number];

function texto(v: string | string[] | undefined): string {
  return typeof v === "string" ? v : "";
}

export default async function PaginaEntrar({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const modo: Modo = (MODOS as readonly string[]).includes(texto(sp.modo)) ? (texto(sp.modo) as Modo) : "link";
  const enviado = sp.enviado === "1";
  const email = texto(sp.email);
  const codigoDoErro = texto(sp.erro);
  const espera = segundosDaUrl(texto(sp.espera));
  const erro =
    codigoDoErro === "limite" && espera ? `Muitos pedidos em pouco tempo. Tente de novo em ${textoDaEspera(espera)}.` : (TEXTOS as Record<string, string>)[codigoDoErro];
  const repetido = enviado && sp.repetido === "1";
  const reenvio = texto(sp.reenvio);
  const proximo = caminhoSeguro(texto(sp.proximo) || null);
  const comProximo = (href: string) => (proximo !== "/" ? `${href}${href.includes("?") ? "&" : "?"}proximo=${encodeURIComponent(proximo)}` : href);

  const titulo = enviado ? "Veja seu e-mail" : modo === "senha" ? "Entrar com senha" : modo === "esqueci" ? "Redefinir senha" : "Entrar";
  // O e-mail padrão da Supabase (plano grátis) traz só o link, em inglês: o link basta.
  const descricao = enviado
    ? modo === "esqueci"
      ? `Se ${email} tiver conta, o e-mail para redefinir a senha chega em instantes. Toque no link do e-mail neste mesmo navegador.`
      : `Se ${email} tiver conta, o link de acesso chega em instantes. Toque no link do e-mail neste mesmo navegador e você entra.`
    : modo === "senha"
      ? "Digite seu e-mail e a senha que você criou."
      : modo === "esqueci"
        ? "Digite seu e-mail. Você recebe um link para criar uma nova senha."
        : "Digite seu e-mail. Você recebe um link de acesso, sem senha.";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-titulos text-[26px] leading-tight font-normal tracking-[-0.03em]">
          <h1>{titulo}</h1>
        </CardTitle>
        <CardDescription>{descricao}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {erro && (
          <p role="alert" className="rounded-dentro border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-erro-texto">
            {erro}
          </p>
        )}

        {modo === "link" && !enviado && (
          <form action={pedirLink} className="space-y-4">
            <input type="hidden" name="proximo" value={proximo} />
            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required autoFocus defaultValue={email} placeholder="voce@exemplo.com" className="h-11" />
            </div>
            <BotaoEnviar className="h-11 w-full">Receber link de acesso</BotaoEnviar>
          </form>
        )}

        {modo === "senha" && (
          <form action={entrarComSenha} className="space-y-4">
            <input type="hidden" name="proximo" value={proximo} />
            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input id="email" name="email" type="email" autoComplete="username" inputMode="email" required autoFocus={!email} defaultValue={email} placeholder="voce@exemplo.com" className="h-11" />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="senha">Senha</Label>
                <Link href={`/entrar?modo=esqueci${email ? `&email=${encodeURIComponent(email)}` : ""}`} className="inline-flex min-h-6 items-center text-xs font-medium text-primario-texto underline underline-offset-4">
                  Esqueci minha senha
                </Link>
              </div>
              <Input id="senha" name="senha" type="password" autoComplete="current-password" required autoFocus={Boolean(email)} minLength={8} className="h-11" />
            </div>
            <BotaoEnviar className="h-11 w-full">Entrar</BotaoEnviar>
          </form>
        )}

        {modo === "esqueci" && !enviado && (
          <form action={pedirRedefinicao} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required autoFocus defaultValue={email} placeholder="voce@exemplo.com" className="h-11" />
            </div>
            <BotaoEnviar className="h-11 w-full">Enviar link de redefinição</BotaoEnviar>
          </form>
        )}

        {enviado && (
          <>
            {repetido && (
              <p role="status" className="rounded-dentro border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
                Você já pediu {modo === "esqueci" ? "a redefinição" : "um link"} para este e-mail há menos de 1 minuto. Use o e-mail que chegou (confira o spam) ou peça outro quando o botão liberar.
              </p>
            )}
            <ul className="space-y-1.5 rounded-dentro border bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
              <li>O e-mail pode chegar em inglês, com o assunto &ldquo;{modo === "esqueci" ? "Reset Your Password" : "Your Magic Link"}&rdquo;. Confira também o spam.</li>
              <li>Abra o link neste mesmo navegador: em outro aparelho ele não entra.</li>
            </ul>
            <form action={confirmarCodigo} className="space-y-3">
              <input type="hidden" name="email" value={email} />
              <input type="hidden" name="proximo" value={proximo} />
              <input type="hidden" name="tipo" value={modo === "esqueci" ? "recovery" : "email"} />
              <div className="space-y-2">
                <Label htmlFor="token">Se o e-mail mostrar um código, digite aqui</Label>
                <Input id="token" name="token" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="000000" aria-describedby="token-ajuda" className="h-12 text-center font-mono text-lg tracking-[0.5em]" />
                <p id="token-ajuda" className="text-xs text-muted-foreground">
                  Opcional. Só aparece código quando o sistema usa um remetente próprio.
                </p>
              </div>
              <BotaoEnviar variant="outline" className="h-11 w-full">
                {modo === "esqueci" ? "Continuar com o código" : "Entrar com o código"}
              </BotaoEnviar>
            </form>
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              <form action={modo === "esqueci" ? pedirRedefinicao : pedirLink}>
                <input type="hidden" name="email" value={email} />
                <input type="hidden" name="proximo" value={proximo} />
                <BotaoReenviar key={reenvio || "sem-espera"} segundos={segundosDaUrl(reenvio) ?? 0} />
              </form>
              <Link href={modo === "esqueci" ? "/entrar?modo=esqueci" : "/entrar"} className="inline-flex min-h-11 items-center font-medium text-primario-texto underline underline-offset-4">
                Usar outro e-mail
              </Link>
            </div>
          </>
        )}

        {!enviado && (
          <nav aria-label="Outras formas de entrar" className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            {modo !== "link" && (
              <Link href={comProximo("/entrar")} className="inline-flex min-h-11 items-center font-medium text-primario-texto underline underline-offset-4">
                Entrar com link de acesso
              </Link>
            )}
            {modo !== "senha" && (
              <Link href={comProximo("/entrar?modo=senha")} className="inline-flex min-h-11 items-center font-medium text-primario-texto underline underline-offset-4">
                Entrar com senha
              </Link>
            )}
          </nav>
        )}

        <p className="text-xs text-muted-foreground">Ainda não tem acesso? Peça o link de convite a quem administra o sistema.</p>
      </CardContent>
    </Card>
  );
}
