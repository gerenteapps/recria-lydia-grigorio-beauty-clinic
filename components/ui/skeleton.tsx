import { cn } from "cn"

// Esqueleto: só pulsa sem prefers-reduced-motion. Mostre a partir de 300 ms de espera (UX §7).
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn("rounded-[var(--raio-md)] bg-superficie-2 motion-safe:animate-pulse", className)}
      {...props}
    />
  )
}

export { Skeleton }
