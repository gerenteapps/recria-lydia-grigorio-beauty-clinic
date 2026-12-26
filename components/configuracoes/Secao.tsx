import { cn } from "@/lib/utils";

// Bloco de Configurações: título, frase e conteúdo no cartão branco do workspace (borda de 1 px).
export function Secao({ titulo, texto, children, className, id }: { titulo: string; texto?: React.ReactNode; children: React.ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} aria-labelledby={id ? `${id}-titulo` : undefined} className={cn("respiro-cartao rounded-cartao border border-borda bg-superficie shadow-cartao", className)}>
      <h2 id={id ? `${id}-titulo` : undefined} className="text-[15px] font-medium text-texto">
        {titulo}
      </h2>
      {texto && <p className="mt-1 text-sm text-texto-secundario">{texto}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}
