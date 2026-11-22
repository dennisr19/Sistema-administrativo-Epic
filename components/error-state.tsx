"use client"

import { IconAlertTriangle, IconLoader2, IconRefresh, IconWifiOff } from "@tabler/icons-react"
import { useEffect } from "react"

import { Button } from "@/components/ui/button"
import { useSilentRetry } from "@/hooks/use-silent-retry"

type ErrorStateProps = {
  error: Error & { digest?: string }
  /**
   * `retry` y no `reset`: `reset` solo vuelve a pintar lo que ya había, sin
   * pedir nada al servidor. Si la pantalla cayó porque la respuesta llegó
   * cortada (el teléfono se bloqueó a media carga), reintentar con `reset`
   * repetía el mismo error y la única salida era salir y volver a entrar.
   */
  retry: () => void
}

const shell = "flex min-h-svh flex-col items-center justify-center gap-4 px-6 text-center"

/**
 * Boundary compartido por `app/(app)/error.tsx` y `app/(auth)/error.tsx`.
 * Primero reintenta solo y en silencio (ver `useSilentRetry`); sin conexión
 * espera a que vuelva; el error con su botón aparece solo si eso no alcanza.
 */
export function ErrorState({ error, retry }: ErrorStateProps) {
  const { phase, retryNow } = useSilentRetry(error, retry)

  useEffect(() => {
    console.error("[error-boundary]", error)
  }, [error])

  if (phase === "retrying") {
    return (
      <div className={shell} role="status" aria-label="Cargando">
        <IconLoader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (phase === "offline") {
    return (
      <div className={shell} role="status">
        <IconWifiOff className="size-6 text-muted-foreground" />
        <div className="grid gap-1">
          <p className="font-semibold">Sin conexión</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            La pantalla se carga sola en cuanto vuelva la conexión.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className={shell}>
      <span className="flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
        <IconAlertTriangle className="size-5" />
      </span>
      <div className="grid gap-1">
        <p className="font-semibold">Algo salió mal</p>
        <p className="max-w-sm text-sm text-muted-foreground">
          No pudimos cargar esta pantalla. Puede ser algo pasajero, intenta de nuevo.
        </p>
      </div>
      <Button variant="secondary" className="mt-1 gap-2" onClick={retryNow}>
        <IconRefresh className="size-4" />
        Reintentar
      </Button>
    </div>
  )
}
