import { db } from "@/db"
import { receptionMessages } from "@/db/schema"
import {
  readWhatsAppNotification,
  sameSecret,
  verifyMetaSignature,
} from "@/lib/recepcionista/canales"
import { receptionConfig } from "@/lib/recepcionista/config"

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const config = await receptionConfig()
  const challenge = params.get("hub.challenge")
  if (
    params.get("hub.mode") !== "subscribe" ||
    !challenge ||
    !sameSecret(params.get("hub.verify_token"), config.verifyToken)
  ) {
    return new Response(null, { status: 403 })
  }
  return new Response(challenge)
}

export async function POST(request: Request) {
  const { organizationId, metaSecret, waNumberId } = await receptionConfig()
  if (!organizationId || !metaSecret || !waNumberId) return new Response(null, { status: 503 })

  const body = await request.text()
  if (!(await verifyMetaSignature(body, request.headers.get("x-hub-signature-256"), metaSecret))) {
    return new Response(null, { status: 403 })
  }
  let payload: unknown
  try {
    payload = JSON.parse(body)
  } catch {
    return new Response(null, { status: 400 })
  }
  const messages = readWhatsAppNotification(payload, waNumberId)
  if (!messages) return new Response(null, { status: 400 })
  if (messages.length) {
    const client = await db()
    for (const message of messages) {
      await client
        .insert(receptionMessages)
        .values({
          ...message,
          organizationId,
          channel: "whatsapp",
        })
        .onConflictDoNothing()
    }
  }
  return new Response(null, { status: 200 })
}
