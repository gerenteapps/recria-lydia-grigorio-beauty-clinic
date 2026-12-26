"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";

// Alterna claro/escuro (next-themes, classe no <html>, guardado no navegador como na
// referência). Os dois ícones vão no HTML e o CSS mostra um: sem piscar na hidratação.

export function BotaoTema({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button type="button" variant="ghost" size="icon" className={className} aria-label="Alternar tema claro e escuro" title="Tema" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
      <Sun className="size-5 dark:hidden" aria-hidden />
      <Moon className="hidden size-5 dark:block" aria-hidden />
    </Button>
  );
}
