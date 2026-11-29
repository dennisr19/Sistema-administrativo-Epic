import "server-only"

import { timingSafeEqual } from "node:crypto"
import { z } from "zod"
import type { ReceptionConfig } from "./config"

export function sameSecret(received: string | null, expected?: string) {
  if (!received || !expected) return false
  const a = Buffer.from(received)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function verifyMetaSignature(body: string, signature: string | null, secret?: string) {
  if (!secret || !signature) return false
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
  const digest = await crypto.subtle.sign("HMAC", key, encoder.encode(body))
  return sameSecret(signature, `sha256=${Buffer.from(digest).toString("hex")}`)
}

const notification = z.object({
  object: z.literal("whatsapp_business_account"),
  entry: z.array(
    z.object({
      changes: z.array(
        z.object({
          field: z.string(),
          value: z.object({
            metadata: z.object({ phone_number_id: z.string() }).optional(),
            messages: z
              .array(
                z.object({
                  id: z.string().min(1).max(200),
                  from: z.string().regex(/^\d{8,15}$/),
                  timestamp: z.string().regex(/^\d{1,10}$/),
                  type: z.string(),
                  text: z.object({ body: z.string() }).optional(),
                }),
              )
              .optional(),
          }),
        }),
      ),
    }),
  ),
})

export function readWhatsAppNotification(payload: unknown, phoneId: string) {
  const result = notification.safeParse(payload)
  if (!result.success) return null
  return result.data.entry.flatMap((entry) =>
    entry.changes.flatMap(({ field, value }) => {
      if (field !== "messages" || value.metadata?.phone_number_id !== phoneId) return []
      return (value.messages ?? []).map((message) => ({
        id: `whatsapp:${message.id}`,
        phone: message.from,
        body: message.type === "text" ? (message.text?.body.slice(0, 4000) ?? "") : "",
        receivedAt: Math.min(Date.now(), Number(message.timestamp) * 1000),
      }))
    }),
  )
}

export async function sendWhatsApp(config: ReceptionConfig, phone: string, text: string) {
  const { waToken, waNumberId, graphVersion } = config
  if (!waToken || !waNumberId || !graphVersion?.match(/^v\d+\.\d+$/)) {
    throw new Error("WhatsApp no configurado")
  }
  const response = await fetch(
    `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(waNumberId)}/messages`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${waToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: phone,
        type: "text",
        text: { body: text },
      }),
      signal: AbortSignal.timeout(15_000),
    },
  )
  if (!response.ok) throw new Error(`Meta HTTP ${response.status}`)
}
