// Entrada del Worker: envuelve el que genera OpenNext para dejar un rastro de
// cada request en Workers Logs. Sirve para ver lo que el navegador no ve:
// requests que nunca responden, cuerpos que se cortan a la mitad.
//
// Cada línea es JSON con `evento`:
// - req:inicio     llegó el request
// - req:respuesta  Next devolvió encabezados (estado y ms hasta ahí)
// - req:fin        el cuerpo terminó de enviarse
// - req:cortada    el cliente se fue antes de que terminara el cuerpo
// - req:lenta      pasaron 10 s sin encabezados (se repite cada 10 s)
// - req:error      el handler lanzó
//
// Un request con `req:inicio` y sin `req:respuesta` es uno colgado.

import nextWorker from "./.open-next/worker.js"

/** Cada cuánto avisar que un request sigue sin responder. */
const SLOW_MS = 10_000

const log = (evento, datos) => console.log(JSON.stringify({ evento, ...datos }))

/** Solo tráfico con sesión: los bots que escanean el sitio no aportan nada. */
const conSesion = (request) => (request.headers.get("cookie") ?? "").includes("session_token")

function tipoDe(headers) {
  if (headers.get("next-action")) return "accion"
  if (headers.get("next-router-prefetch")) return "prefetch"
  if (headers.get("rsc")) return "rsc"
  return "documento"
}

export default {
  async scheduled(_controller, env, ctx) {
    if (!env.RECEPTION_JOB_TOKEN) return
    const response = await nextWorker.fetch(
      new Request(new URL("/api/recepcionista/trabajo", env.BETTER_AUTH_URL), {
        method: "POST",
        headers: { Authorization: `Bearer ${env.RECEPTION_JOB_TOKEN}` },
      }),
      env,
      ctx,
    )
    if (!response.ok) throw new Error(`Recepcionista HTTP ${response.status}`)
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    // Fuera: estáticos, el endpoint de logs del navegador (ya escribe su
    // propia línea) y el tráfico sin sesión.
    const ruido =
      url.pathname.startsWith("/_next/") ||
      url.pathname.startsWith("/cdn-cgi/") ||
      url.pathname === "/api/client-log"
    if (ruido || !conSesion(request)) return nextWorker.fetch(request, env, ctx)

    const inicio = Date.now()
    const ms = () => Date.now() - inicio
    const base = {
      req: request.headers.get("cf-ray") ?? crypto.randomUUID().slice(0, 8),
      metodo: request.method,
      ruta: url.pathname,
      tipo: tipoDe(request.headers),
    }

    log("req:inicio", base)
    const lenta = setInterval(() => log("req:lenta", { ...base, ms: ms() }), SLOW_MS)

    let response
    try {
      response = await nextWorker.fetch(request, env, ctx)
    } catch (error) {
      log("req:error", { ...base, ms: ms(), error: String(error?.stack ?? error) })
      throw error
    } finally {
      clearInterval(lenta)
    }

    log("req:respuesta", { ...base, estado: response.status, ms: ms() })
    if (!response.body) return response

    // Se pasa el cuerpo por un stream propio solo para saber cuándo termina o
    // si el cliente lo cortó. No se toca el contenido.
    const { readable, writable } = new TransformStream()
    ctx.waitUntil(
      response.body.pipeTo(writable).then(
        () => log("req:fin", { ...base, ms: ms() }),
        (error) => log("req:cortada", { ...base, ms: ms(), error: String(error) }),
      ),
    )
    return new Response(readable, response)
  },
}
