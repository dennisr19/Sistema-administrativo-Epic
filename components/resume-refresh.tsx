"use client"

import { useRouter } from "next/navigation"
import { useEffect } from "react"

/** Menos que esto en segundo plano no amerita volver a pedir nada. */
const AWAY_MS = 60_000

/**
 * Al volver al sistema después de un rato (el teléfono se bloqueó, se cambió
 * de app) o al recuperar la conexión, vuelve a pedir la pantalla actual.
 *
 * Una respuesta que el navegador dejó a medias al irse a segundo plano
 * —Cloudflare las registra como `clientDisconnected`— dejaba la pantalla en
 * esqueleto para siempre. Y el layout (catálogos, avisos de la campana) no se
 * vuelve a pedir al navegar, así que sin esto quedaba con datos de horas.
 *
 * `router.refresh()` trae la pantalla y el layout frescos y conserva el
 * estado de los componentes cliente. El borrador de una reserva, además,
 * vive en su store (`lib/reservation-drafts.ts`), fuera de todo esto.
 */
export function ResumeRefresh() {
  const router = useRouter()

  useEffect(() => {
    let hiddenAt: number | null = null

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now()
        return
      }
      if (hiddenAt !== null && Date.now() - hiddenAt >= AWAY_MS) router.refresh()
      hiddenAt = null
    }
    const onOnline = () => router.refresh()

    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("online", onOnline)
    return () => {
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("online", onOnline)
    }
  }, [router])

  return null
}
