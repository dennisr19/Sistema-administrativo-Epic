"use client"

import { useEffect, useRef } from "react"

import { logClient } from "@/lib/client-log"
import type { ReservationFormState } from "@/lib/reservation-input"

/** Un guardado que sigue pendiente después de esto se reporta como atorado. */
const STUCK_MS = 10_000

/**
 * Rastro del formulario de reserva en el navegador. Del lado del servidor
 * `saveReservationAction` deja `reserva:guardar:*`; esto completa lo que el
 * servidor no ve: que se presionó guardar y que la respuesta nunca llegó.
 */
export function useSaveTelemetry({
  modo,
  saving,
  state,
  restored,
}: {
  modo: "create" | "edit"
  saving: boolean
  state: ReservationFormState
  /** Si al abrir el formulario ya había un borrador guardado. */
  restored: boolean
}) {
  const startedAt = useRef<number | null>(null)

  // Solo al montar: dice si la persona volvió a un borrador a medias.
  // biome-ignore lint/correctness/useExhaustiveDependencies: es un evento de apertura
  useEffect(() => {
    logClient("reserva:abrir", { modo, borradorRestaurado: restored })
  }, [])

  useEffect(() => {
    if (!saving) return
    const at = Date.now()
    startedAt.current = at
    logClient("reserva:enviar", { modo })
    const timer = setTimeout(
      () => logClient("reserva:guardado-atorado", { modo, ms: Date.now() - at }),
      STUCK_MS,
    )
    return () => clearTimeout(timer)
  }, [saving, modo])

  useEffect(() => {
    if (state.status !== "error") return
    const ms = startedAt.current ? Date.now() - startedAt.current : null
    logClient("reserva:respuesta-error", {
      modo,
      mensaje: state.message,
      campos: state.errors ? Object.keys(state.errors) : [],
      ms,
    })
  }, [state, modo])
}
