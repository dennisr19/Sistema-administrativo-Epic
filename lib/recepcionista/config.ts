import "server-only"

import { getCloudflareContext } from "@opennextjs/cloudflare"

type ReceptionEnv = CloudflareEnv & Record<string, string | undefined>

export async function receptionConfig() {
  const { env } = await getCloudflareContext({ async: true })
  const vars = env as ReceptionEnv
  return {
    organizationId: vars.RECEPTION_ORGANIZATION_ID,
    approver: vars.RECEPTION_APPROVER_EMAIL?.trim().toLowerCase(),
    jobToken: vars.RECEPTION_JOB_TOKEN,
    openaiKey: vars.RECEPTION_OPENAI_KEY,
    model: vars.RECEPTION_OPENAI_MODEL || "gpt-4o-mini",
    metaSecret: vars.RECEPTION_META_APP_SECRET,
    verifyToken: vars.RECEPTION_META_VERIFY_TOKEN,
    waToken: vars.RECEPTION_WHATSAPP_TOKEN,
    waNumberId: vars.RECEPTION_WHATSAPP_PHONE_ID,
    graphVersion: vars.RECEPTION_META_GRAPH_VERSION,
    gmailClient: vars.RECEPTION_GMAIL_CLIENT_ID,
    gmailSecret: vars.RECEPTION_GMAIL_CLIENT_SECRET,
    gmailRefresh: vars.RECEPTION_GMAIL_REFRESH_TOKEN,
    gmailLabel: vars.RECEPTION_GMAIL_LABEL_ID,
    gmailSince: vars.RECEPTION_GMAIL_START_EPOCH,
  }
}

export type ReceptionConfig = Awaited<ReturnType<typeof receptionConfig>>
