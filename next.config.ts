import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare"
import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  devIndicators: false,
  // Sin `staleTimes`: el Router Cache del navegador no guarda pantallas
  // dinámicas (todas lo son, cada una lee la sesión). Cada navegación pide la
  // ruta fresca y lo de la pantalla anterior se descarta. Antes se reusaban
  // hasta 3 minutos, y una respuesta que el navegador dejó a medias al irse
  // a segundo plano se reusaba rota. La velocidad la da el Data Cache del
  // servidor en KV, que no depende de la conexión del cliente.
}

// D1 y KV usan el emulador local. El modelo se conecta desde el Worker desplegado.
initOpenNextCloudflareForDev({ remoteBindings: false })

export default nextConfig
