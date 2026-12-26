import NextLink from "next/link"
import type * as React from "react"

import { SinalDeNavegacao } from "@/components/ui/sinal-de-navegacao"

// Link do kit (13/12/2026): o next/link com o sinal de navegação dentro. Use este, não o next/link.
// Os dois apps não têm tela de carregamento entre as telas: num clique, a tela atual fica até a nova
// chegar do servidor (sem o piso de 300 ms que o React põe num loading.tsx). Enquanto isso, o link
// clicado ganha [data-navegando] (menus e abas o marcam na hora) e, depois de 150 ms, a barra fina do
// alto corre até a página nova aparecer.
function Link({ children, ...props }: React.ComponentProps<typeof NextLink>) {
  return (
    <NextLink {...props}>
      {children}
      <SinalDeNavegacao />
    </NextLink>
  )
}

// A barra fina do alto da área logada (uma por casca). Só aparece com um link em [data-navegando] há
// mais de 150 ms; para quem reduz movimento, fica parada (globals.css, .barra-de-navegacao).
function BarraDeNavegacao() {
  return <div aria-hidden="true" className="barra-de-navegacao" />
}

export default Link
export { BarraDeNavegacao, Link }
