"use client"

import "./globals.css"

import { useSilentRetry } from "@/hooks/use-silent-retry"

/**
 * Reemplaza `<html>`/`<body>` enteros. Se monta cuando falla un layout: el
 * raíz o el de `(app)` (sesión, catálogos, avisos), porque el `error.tsx` de
 * un segmento no cubre a su propio layout.
 *
 * Igual que `ErrorState`: primero reintenta en silencio. Si no alcanza, el
 * botón recarga la página completa, que es lo que la persona hacía a mano
 * saliendo y volviendo a entrar.
 */
export default function GlobalError({ error, retry }: { error: Error; retry: () => void }) {
  const { phase } = useSilentRetry(error, retry)

  return (
    <html lang="es" className="scheme-light">
      <body className="flex min-h-svh flex-col items-center justify-center gap-4 px-6 text-center font-sans antialiased">
        {phase === "failed" ? (
          <>
            <div className="grid gap-1">
              <p className="font-semibold">Algo salió mal</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                No pudimos cargar Sistema Administrativo Epic. Intenta de nuevo en un momento.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
            >
              Reintentar
            </button>
          </>
        ) : (
          <p className="text-sm text-muted-foreground" role="status">
            {phase === "offline" ? "Sin conexión. Se carga sola al volver." : "Cargando…"}
          </p>
        )}
      </body>
    </html>
  )
}
