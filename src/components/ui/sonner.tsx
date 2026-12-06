import type * as React from "react"
import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { Toaster as Sonner, type ToasterProps } from "sonner"

/*
 * Composant shadcn « sonner ». Deux écarts au registre :
 * - le thème vient de l'application (prop `theme`) au lieu de next-themes ;
 * - les variables du projet sont des canaux HSL, d'où `hsl(var(--x))`.
 */

function releaseToastGesture(event: React.PointerEvent<HTMLDivElement>) {
  const target = event.target
  if (event.pointerType !== "touch" || !(target instanceof Element)) return
  const list = target.closest("[data-sonner-toaster]")
  if (!list) return
  // Un balayage natif se termine par pointercancel : on clôt le glisser et on
  // relance les minuteurs, sans activer ni fermer la notification.
  target.dispatchEvent(new Event("dragend", { bubbles: true }))
  list.dispatchEvent(new Event("pointerup", { bubbles: true }))
}

const Toaster = ({ theme = "system", ...props }: ToasterProps) => {
  return (
    <div onPointerCancel={releaseToastGesture}>
      <Sonner
        theme={theme}
        className="toaster group"
        icons={{
          success: <CircleCheckIcon className="size-4" />,
          info: <InfoIcon className="size-4" />,
          warning: <TriangleAlertIcon className="size-4" />,
          error: <OctagonXIcon className="size-4" />,
          loading: <Loader2Icon className="size-4 animate-spin" />,
        }}
        style={
          {
            "--normal-bg": "hsl(var(--popover))",
            "--normal-text": "hsl(var(--popover-foreground))",
            "--normal-border": "hsl(var(--border))",
            "--border-radius": "var(--radius)",
          } as React.CSSProperties
        }
        {...props}
      />
    </div>
  )
}

export { Toaster }
