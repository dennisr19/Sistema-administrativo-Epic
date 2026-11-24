/** Un evento es una línea; nada legítimo se acerca a esto. */
const MAX_BYTES = 4_000

/**
 * Recibe los eventos de `logClient` y los escribe en Workers Logs. No toca
 * la base ni la sesión a propósito: si el servidor está trabado, este
 * endpoint no debe quedarse esperando lo mismo. El proxy ya exige la cookie,
 * así que solo llega tráfico de gente con sesión.
 */
export async function POST(request: Request) {
  const text = (await request.text()).slice(0, MAX_BYTES)

  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return new Response(null, { status: 400 })
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return new Response(null, { status: 400 })
  }

  console.log(JSON.stringify({ origen: "navegador", ...data }))
  return new Response(null, { status: 204 })
}
