import type { Metadata, Viewport } from "next";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";
import { cssDaAparencia, temaPadraoDaAparencia } from "@/lib/recria/aparencia";
import { lerAparencia } from "@/lib/recria/aparencia-servidor";
import { lerConfig, temaInicial } from "@/lib/recria/config";
import "./globals.css";

// Raiz do sistema gerado: título e tema vêm do recria.config.json (validado no boot);
// as fontes chegam por CSS (app/tema.css, @font-face auto-hospedado), não por next/font.
const config = lerConfig();

export const metadata: Metadata = {
  title: { default: config.nome, template: `%s · ${config.nome}` },
  description: `${config.nome} — sistema feito com Recr.ia.`,
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// No celular, a rolagem até um campo com foco desconta a barra inferior fixa (scroll-padding-bottom).
// O tema é uma classe no <html> posta pelo next-themes antes da pintura (padrão do config; a
// pessoa pode trocar e fica no navegador). suppressHydrationWarning porque ela vem do navegador.
// A aparência ao vivo (0011, T10): as cores e os cantos que o Studio grava entram por cima do tema.css,
// sem deploy; o CSS só leva nomes da lista e valores validados (lib/recria/aparencia.ts).
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const aparencia = await lerAparencia();
  const css = cssDaAparencia(aparencia);
  return (
    <html lang="pt-BR" className="h-full max-md:scroll-pb-[calc(56px+env(safe-area-inset-bottom)+16px)]" suppressHydrationWarning>
      {css ? (
        <head>
          <style id="aparencia-ao-vivo" dangerouslySetInnerHTML={{ __html: css }} />
        </head>
      ) : null}
      <body className="flex min-h-full flex-col bg-background font-texto text-foreground antialiased">
        <ThemeProvider attribute="class" defaultTheme={temaPadraoDaAparencia(aparencia) ?? temaInicial()} enableSystem={false} disableTransitionOnChange storageKey="tema">
          {children}
          <Toaster position="top-center" richColors />
        </ThemeProvider>
      </body>
    </html>
  );
}
