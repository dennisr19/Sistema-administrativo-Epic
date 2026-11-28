import { sameSecret } from "@/lib/recepcionista/canales"
import { receptionConfig } from "@/lib/recepcionista/config"
import { runReception } from "@/lib/recepcionista/trabajo"

export async function POST(request: Request) {
  const config = await receptionConfig()
  if (!config.jobToken || !config.organizationId || !config.approver || !config.openaiKey) {
    return new Response(null, { status: 503 })
  }
  if (!sameSecret(request.headers.get("authorization"), `Bearer ${config.jobToken}`)) {
    return new Response(null, { status: 403 })
  }
  await runReception(config, config.organizationId)
  return new Response(null, { status: 204 })
}
