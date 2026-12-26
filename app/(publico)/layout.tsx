import { Marca } from "@/components/layout/Marca";
import { Selo } from "@/components/layout/Selo";

// Fundo das telas de entrada (DESIGN.md §8): o claro do tema com o brilho da cor no topo e a grade
// diagonal de 20 px, feitos só com as variáveis do tema (nada de hex no componente).
const TEXTURA: React.CSSProperties = {
  backgroundImage:
    "radial-gradient(circle at 50% 0%, color-mix(in oklch, var(--primario) 8%, transparent), transparent 560px), linear-gradient(135deg, color-mix(in oklch, var(--texto) 4%, transparent) 1px, transparent 1px)",
  backgroundSize: "auto, 20px 20px",
};

// Entrar, convite e criar conta: página clara com textura, a marca do sistema no topo e o cartão
// branco no centro; a lógica de cada tela fica nela. Marca, cartão e selo ficam em landmarks
// (header, main e footer).
export default function LayoutPublico({ children }: { children: React.ReactNode }) {
  return (
    <div data-tema="claro" className="flex min-h-dvh flex-col items-center bg-fundo px-4 pt-12 pb-10 sm:pt-16" style={TEXTURA}>
      <header className="mb-8">
        <Marca href="/entrar" tamanho="lg" />
      </header>
      <main className="w-full max-w-md [&_[data-slot=card]]:shadow-cartao">{children}</main>
      <footer className="mt-10">
        <Selo />
      </footer>
    </div>
  );
}
