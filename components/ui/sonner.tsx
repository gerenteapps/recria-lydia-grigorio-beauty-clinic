"use client"

import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

// Toasts no topo central (UX §4.5), com o raio do cartão e as cores da superfície.
// O sonner já anuncia por aria-live; use toast.success("Salvo"), toast.error("Não deu…").
// Rótulos em pt-BR: a região é "Notificações" e o X é "Fechar aviso" (o padrão do sonner é inglês).
const Toaster = ({ position = "top-center", ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      position={position}
      className="toaster group"
      containerAriaLabel="Notificações"
      icons={{
        success: <CircleCheckIcon className="size-4 text-sucesso" />,
        info: <InfoIcon className="size-4 text-info" />,
        warning: <TriangleAlertIcon className="size-4 text-aviso" />,
        error: <OctagonXIcon className="size-4 text-erro" />,
        loading: <Loader2Icon className="size-4 motion-safe:animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--superficie)",
          "--normal-text": "var(--texto)",
          "--normal-border": "var(--borda-forte)",
          "--border-radius": "var(--raio-cartao)",
          "--font-family": "var(--fonte-texto)",
        } as React.CSSProperties
      }
      toastOptions={{
        closeButtonAriaLabel: "Fechar aviso",
        classNames: {
          toast: "cn-toast shadow-flutuante!",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
