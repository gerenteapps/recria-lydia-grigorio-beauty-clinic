"use client"

import { useLinkStatus } from "next/link"

// Sinal de navegação (13/12/2026): mora dentro de cada Link do kit (components/ui/link.tsx). Enquanto a
// página daquele link carrega, deixa um marcador vazio e oculto, [data-navegando], que o CSS usa de
// duas formas: o próprio link fica marcado na hora (has-[[data-navegando]] nos menus e nas abas) e,
// se a troca passar de 150 ms, a barra fina do alto corre (BarraDeNavegacao, no globals.css).
function SinalDeNavegacao() {
  const { pending } = useLinkStatus()
  return pending ? <span data-navegando="" hidden /> : null
}

export { SinalDeNavegacao }
