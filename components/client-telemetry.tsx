"use client"

import { usePathname } from "next/navigation"
import { useEffect, useRef } from "react"

import { logClient } from "@/lib/client-log"

/**
 * Una navegación que tarda más que esto se reporta como atorada y se completa
 * con una carga entera de la página.
 */
const STUCK_MS = 8_000

type PendingNav = { hacia: string; desde: string; at: number; timer: ReturnType<typeof setTimeout> }

/**
 * Lo que solo el navegador ve: cuánto estuvo fuera la pestaña, navegaciones
 * que terminan o se quedan atoradas, errores de JavaScript. Junto a los
 * `req:*` del worker, permite reconstruir qué pasó cuando alguien dice "se
 * pegó y tuve que salir y volver a entrar".
 */
export function ClientTelemetry() {
  const pathname = usePathname()
  const pending = useRef<PendingNav | null>(null)

  // Una navegación termina cuando la ruta de verdad cambia.
  useEffect(() => {
    const nav = pending.current
    if (!nav || nav.hacia !== pathname) return
    clearTimeout(nav.timer)
    logClient("nav:ok", { desde: nav.desde, hacia: nav.hacia, ms: Date.now() - nav.at })
    pending.current = null
  }, [pathname])

  useEffect(() => {
    let hiddenAt: number | null = null

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now()
        logClient("pestana:oculta")
        return
      }
      logClient("pestana:visible", { fueraMs: hiddenAt ? Date.now() - hiddenAt : null })
      hiddenAt = null
    }

    // Captura los clics en links internos: es el inicio de una navegación.
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a[href^='/']")
      if (!link || event.metaKey || event.ctrlKey) return
      const hacia = new URL((link as HTMLAnchorElement).href).pathname
      const desde = window.location.pathname
      if (hacia === desde) return

      if (pending.current) clearTimeout(pending.current.timer)
      const at = Date.now()
      const timer = setTimeout(() => {
        logClient("nav:atorada", { desde, hacia, ms: Date.now() - at })
        // Lo que la persona hacía a mano ("salir y volver a entrar"): una
        // carga completa no depende de nada de lo que quedó colgado. El
        // borrador de reserva sobrevive porque vive en sessionStorage.
        window.location.assign(hacia)
      }, STUCK_MS)
      pending.current = { hacia, desde, at, timer }
    }

    const onError = (event: ErrorEvent) =>
      logClient("js:error", { mensaje: event.message, fuente: event.filename })
    const onRejection = (event: PromiseRejectionEvent) =>
      logClient("js:promesa-rechazada", { mensaje: String(event.reason?.message ?? event.reason) })
    const onOnline = () => logClient("red:en-linea")
    const onOffline = () => logClient("red:sin-conexion")

    logClient("app:carga")
    document.addEventListener("visibilitychange", onVisibility)
    document.addEventListener("click", onClick, { capture: true })
    window.addEventListener("error", onError)
    window.addEventListener("unhandledrejection", onRejection)
    window.addEventListener("online", onOnline)
    window.addEventListener("offline", onOffline)
    return () => {
      document.removeEventListener("visibilitychange", onVisibility)
      document.removeEventListener("click", onClick, { capture: true })
      window.removeEventListener("error", onError)
      window.removeEventListener("unhandledrejection", onRejection)
      window.removeEventListener("online", onOnline)
      window.removeEventListener("offline", onOffline)
    }
  }, [])

  return null
}
