import * as React from "react"
import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { Toaster as Sonner, type ToasterProps } from "sonner"

import { useMediaQuery } from "@/hooks/useMediaQuery"
import { isModalOpen, subscribeModalStack } from "@/platform/modalStack"

/*
 * Composant shadcn « sonner ». Trois écarts au registre :
 * - le thème vient de l'application (prop `theme`) au lieu de next-themes ;
 * - les variables du projet sont des canaux HSL, d'où `hsl(var(--x))` ;
 * - sur téléphone, une notification passe en haut tant qu'une fenêtre est
 *   ouverte : en bas, elle cachait les choix et le bouton principal.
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

const Toaster = ({ theme = "system", position, ...props }: ToasterProps) => {
  const phone = useMediaQuery("(max-width: 600px)")
  const modalOpen = React.useSyncExternalStore(subscribeModalStack, isModalOpen, () => false)
  return (
    <div onPointerCancel={releaseToastGesture}>
      <Sonner
        theme={theme}
        position={phone && modalOpen ? "top-center" : position}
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
