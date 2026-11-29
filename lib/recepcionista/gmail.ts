import "server-only"

import { and, eq, inArray } from "drizzle-orm"
import { db } from "@/db"
import { receptionMessages } from "@/db/schema"
import type { ReceptionConfig } from "./config"

type GmailPart = {
  mimeType?: string
  headers?: { name: string; value: string }[]
  body?: { data?: string }
  parts?: GmailPart[]
}

function plainText(part?: GmailPart): string {
  if (!part) return ""
  if (part.mimeType === "text/plain" && part.body?.data) {
    return Buffer.from(part.body.data, "base64url").toString("utf8")
  }
  if (part.mimeType?.startsWith("multipart/")) {
    return (part.parts ?? []).map(plainText).filter(Boolean).join("\n")
  }
  return ""
}

export async function importGmail(config: ReceptionConfig, organizationId: string) {
  const { gmailClient, gmailSecret, gmailRefresh, gmailLabel, gmailSince } = config
  if (
    !gmailClient ||
    !gmailSecret ||
    !gmailRefresh ||
    !gmailLabel ||
    !gmailSince?.match(/^\d{10}$/)
  ) {
    return
  }
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: gmailRefresh,
      client_id: gmailClient,
      client_secret: gmailSecret,
    }),
    signal: AbortSignal.timeout(15_000),
  })
  if (!tokenResponse.ok) throw new Error(`Google OAuth HTTP ${tokenResponse.status}`)
  const { access_token: token } = (await tokenResponse.json()) as { access_token?: string }
  if (!token) throw new Error("Google no devolvió un token")

  async function gmailGet<T>(path: string): Promise<T> {
    const result = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
    })
    if (!result.ok) throw new Error(`Gmail HTTP ${result.status}`)
    return result.json() as Promise<T>
  }

  const client = await db()
  const params = new URLSearchParams({
    labelIds: gmailLabel,
    q: `after:${gmailSince}`,
    maxResults: "50",
  })
  let imported = 0
  do {
    const listed = await gmailGet<{ messages?: { id: string }[]; nextPageToken?: string }>(
      `?${params}`,
    )
    const ids = (listed.messages ?? []).map(({ id }) => id)
    if (!ids.length) break
    const existing = new Set(
      (
        await client
          .select({ id: receptionMessages.id })
          .from(receptionMessages)
          .where(
            and(
              eq(receptionMessages.organizationId, organizationId),
              inArray(
                receptionMessages.id,
                ids.map((id) => `gmail:${id}`),
              ),
            ),
          )
      ).map(({ id }) => id),
    )

    for (const id of ids.filter((id) => !existing.has(`gmail:${id}`)).slice(0, 8 - imported)) {
      const mail = await gmailGet<{ payload?: GmailPart; snippet?: string; internalDate?: string }>(
        `/${encodeURIComponent(id)}?format=full`,
      )
      const subject = mail.payload?.headers?.find(
        ({ name }) => name.toLowerCase() === "subject",
      )?.value
      await client
        .insert(receptionMessages)
        .values({
          id: `gmail:${id}`,
          organizationId,
          channel: "gmail",
          body: [subject, plainText(mail.payload) || mail.snippet]
            .filter(Boolean)
            .join("\n")
            .slice(0, 6000),
          receivedAt: Number(mail.internalDate) || Date.now(),
        })
        .onConflictDoNothing()
      imported += 1
    }
    if (!listed.nextPageToken) break
    params.set("pageToken", listed.nextPageToken)
  } while (imported < 8)
}
