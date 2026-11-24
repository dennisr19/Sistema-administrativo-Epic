"use client"

import { useEffect, useEffectEvent, useState } from "react"

import { logClient } from "@/lib/client-log"

/** Intentos automáticos antes de mostrarle el error a la persona. */
const SILENT_ATTEMPTS = 3
/** Un fallo después de este tiempo sin fallos empieza una racha nueva. */
const STREAK_RESET_MS = 30_000
/** Si un reintento no resuelve en este tiempo, se deja de esperar en silencio. */
const WATCHDOG_MS = 10_000

export type RetryPhase = "retrying" | "offline" | "failed"

/**
 * La racha vive a nivel de módulo: cada `retry()` que vuelve a fallar monta
 * un boundary nuevo, y el conteo tiene que sobrevivir a eso.
 */
const streak = { count: 0, at: 0 }

const visible = () => document.visibilityState === "visible"

/**
 * Casi todo lo que cae en un error boundary aquí es una respuesta cortada:
 * la pestaña se fue a segundo plano a media carga (en Cloudflare no hay
 * errores de servidor, sí `clientDisconnected`). Eso se arregla pidiendo de
 * nuevo, así que primero se reintenta en silencio —con la pestaña visible y
 * con conexión— y solo si falla varias veces seguidas se le muestra el error.
 */
export function useSilentRetry(error: unknown, retry: () => void) {
  const [phase, setPhase] = useState<RetryPhase>("retrying")
  // Next puede entregar un `retry` nuevo en cada render; el efecto no debe
  // reiniciar la espera por eso.
  const runRetry = useEffectEvent(() => retry())

  // Depende de `error`: un reintento fallido llega como un error nuevo sobre
  // el mismo boundary, y eso es otro intento.
  useEffect(() => {
    if (Date.now() - streak.at > STREAK_RESET_MS) streak.count = 0
    const detail = error instanceof Error ? error : null
    logClient("pantalla:error", {
      mensaje: detail?.message ?? String(error),
      digest: (detail as { digest?: string } | null)?.digest,
      intento: streak.count,
    })
    if (streak.count >= SILENT_ATTEMPTS) {
      logClient("pantalla:error-visible", { mensaje: detail?.message ?? String(error) })
      setPhase("failed")
      return
    }

    let timer: ReturnType<typeof setTimeout> | undefined
    const attempt = () => {
      if (!navigator.onLine) return setPhase("offline")
      if (!visible() || timer) return
      setPhase("retrying")
      // Espera creciente: un tropiezo de red suele resolverse en un segundo.
      timer = setTimeout(
        () => {
          streak.count += 1
          streak.at = Date.now()
          runRetry()
          // Si sigue montado es que no resolvió: no girar para siempre.
          timer = setTimeout(() => setPhase("failed"), WATCHDOG_MS)
        },
        400 * (streak.count + 1),
      )
    }

    attempt()
    window.addEventListener("online", attempt)
    document.addEventListener("visibilitychange", attempt)
    return () => {
      clearTimeout(timer)
      window.removeEventListener("online", attempt)
      document.removeEventListener("visibilitychange", attempt)
    }
  }, [error])

  /** El botón: la persona decide reintentar, así que la racha empieza de cero. */
  const retryNow = () => {
    streak.count = 0
    streak.at = Date.now()
    setPhase("retrying")
    retry()
  }

  return { phase, retryNow }
}
