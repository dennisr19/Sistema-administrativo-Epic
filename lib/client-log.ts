"use client"

/**
 * Identifica la pestaña: une en los logs todo lo que pasó en una misma
 * sesión de uso, sin datos de la persona.
 */
const tab = Math.random().toString(36).slice(2, 10)

/**
 * Manda un evento del navegador a `/api/client-log`, que lo escribe en
 * Workers Logs junto a los del servidor. `sendBeacon` y no `fetch`: no
 * espera respuesta, no compite con la navegación y sale aunque la pestaña se
 * esté yendo a segundo plano.
 */
export function logClient(evento: string, datos: Record<string, unknown> = {}) {
  if (typeof window === "undefined") return
  const body = JSON.stringify({
    evento,
    tab,
    ruta: window.location.pathname,
    visible: document.visibilityState === "visible",
    enLinea: navigator.onLine,
    ...datos,
  })
  try {
    const blob = new Blob([body], { type: "application/json" })
    if (navigator.sendBeacon?.("/api/client-log", blob)) return
    void fetch("/api/client-log", { method: "POST", body, keepalive: true }).catch(() => {})
  } catch {
    // Un log que no sale nunca debe romper la pantalla.
  }
}
