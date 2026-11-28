import "server-only"

import { and, count, desc, eq, inArray, isNull } from "drizzle-orm"
import { type Database, db } from "@/db"
import { receptionMessages, receptionOutbox, receptionRequests, tours } from "@/db/schema"
import { type ReceptionConfig, receptionConfig } from "./config"
import { decidirDisponibilidad } from "./disponibilidad"
import { type Details, detailsSchema, extractDetails } from "./extraccion"

const whatsappWindow = 24 * 60 * 60 * 1000
type Message = typeof receptionMessages.$inferSelect
export type RequestRow = typeof receptionRequests.$inferSelect

export async function receptionApprovalCount(organizationId: string, email: string) {
  const config = await receptionConfig()
  if (config.organizationId !== organizationId || config.approver !== email.trim().toLowerCase()) {
    return 0
  }
  const client = await db()
  const [result] = await client
    .select({ total: count() })
    .from(receptionRequests)
    .where(
      and(
        eq(receptionRequests.organizationId, organizationId),
        eq(receptionRequests.status, "approval"),
      ),
    )
  return result?.total ?? 0
}

export function readDetails(row: RequestRow) {
  const raw = JSON.parse(row.details) as { offer?: string; source?: string }
  return {
    details: detailsSchema.safeParse(raw).data ?? null,
    offer: raw.offer,
    source: raw.source,
  }
}

export function completeDetails(details: Details | null) {
  if (!details?.tour || !details.date || !details.time || !details.client?.trim() || !details.pax) {
    return null
  }
  return {
    tour: details.tour,
    date: details.date,
    time: details.time,
    client: details.client.trim(),
    pax: details.pax,
  }
}

export function queueReply(
  client: Database,
  organizationId: string,
  id: string,
  phone: string,
  body: string,
) {
  return client
    .insert(receptionOutbox)
    .values({
      id,
      organizationId,
      phone,
      body,
      createdAt: Date.now(),
      status: "pending",
    })
    .onConflictDoNothing()
}

async function processMessage(
  client: Database,
  config: ReceptionConfig,
  message: Message,
  catalog: string[],
) {
  const { organizationId, phone } = message
  const [current] = phone
    ? await client
        .select()
        .from(receptionRequests)
        .where(
          and(
            eq(receptionRequests.organizationId, organizationId),
            eq(receptionRequests.phone, phone),
            inArray(receptionRequests.status, [
              "collecting",
              "offered",
              "approval",
              "authorized",
              "approved",
            ]),
          ),
        )
        .orderBy(desc(receptionRequests.updatedAt))
        .limit(1)
    : []
  const previous = current ? readDetails(current) : null
  const now = Date.now()
  const processed = client
    .update(receptionMessages)
    .set({ processedAt: now })
    .where(eq(receptionMessages.id, message.id))
  const en = previous?.details?.language === "en"
  const send = (text: string) =>
    phone && now - message.receivedAt < whatsappWindow
      ? [queueReply(client, organizationId, message.id, phone, text)]
      : []

  if (
    current?.status === "approval" ||
    current?.status === "authorized" ||
    current?.status === "approved"
  ) {
    await client.batch([
      processed,
      ...send(
        en
          ? "Your request is in progress. Our team will review any additional changes."
          : "Tu solicitud está en trámite. El equipo revisará cualquier cambio adicional.",
      ),
    ])
    return
  }

  const confirmation = /^(?:CONFIRMAR|CONFIRM)\s+([A-F0-9]{8})$/i.exec(message.body.trim())
  if (confirmation) {
    const details = completeDetails(previous?.details ?? null)
    if (
      current?.status !== "offered" ||
      !details ||
      confirmation[1].toUpperCase() !== previous?.offer
    ) {
      await client.batch([
        processed,
        ...send(
          en
            ? "Please use the confirmation code from the most recent summary."
            : "Usa el código de confirmación del resumen más reciente.",
        ),
      ])
      return
    }
    const decision = decidirDisponibilidad(details.date, details.time, now)
    const state =
      decision === "requiere-aprobacion"
        ? "approval"
        : decision === "automatica"
          ? "authorized"
          : "review"
    await client.batch([
      processed,
      client
        .update(receptionRequests)
        .set({ status: state, updatedAt: now })
        .where(eq(receptionRequests.id, current.id)),
      ...send(
        state === "approval"
          ? en
            ? "Dennis will check availability. Your booking is pending his approval."
            : "Dennis revisará la disponibilidad. Tu reserva queda pendiente de su aprobación."
          : en
            ? "We received your confirmation request."
            : "Recibimos tu solicitud de confirmación.",
      ),
    ])
    return
  }

  const details = message.body.trim()
    ? await extractDetails(config, message.body, previous?.details ?? null, catalog)
    : null
  if (details?.tour && !catalog.includes(details.tour)) details.tour = null
  const complete = completeDetails(details)
  const decision = complete && decidirDisponibilidad(complete.date, complete.time, now)
  const offer = crypto.randomUUID().slice(0, 8).toUpperCase()
  const english = details?.language === "en"
  const state =
    message.channel === "gmail" ||
    details?.intent !== "booking" ||
    decision === "fecha-invalida" ||
    decision === "salida-pasada"
      ? "review"
      : complete
        ? "offered"
        : "collecting"
  const request = {
    id: current?.id ?? crypto.randomUUID(),
    organizationId,
    phone: phone ?? details?.phone?.replace(/^\+|[\s()-]/g, "").match(/^\d{8,15}$/)?.[0] ?? null,
    details: JSON.stringify({ ...details, offer, source: message.id }),
    status: state,
    updatedAt: now,
  } as const

  let reply = english
    ? "I forwarded your message to the Epic Adventures team."
    : "Pasé tu mensaje al equipo de Epic Adventures."
  if (state === "collecting" && details) {
    const fields = english
      ? [
          [details.tour, "tour"],
          [details.date, "date"],
          [details.time, "time"],
          [details.client, "name"],
          [details.pax, "number of guests"],
        ]
      : [
          [details.tour, "tour"],
          [details.date, "fecha"],
          [details.time, "hora"],
          [details.client, "nombre"],
          [details.pax, "cantidad de pasajeros"],
        ]
    const missing = fields
      .filter(([value]) => !value)
      .map(([, label]) => label)
      .join(", ")
    reply = english
      ? `To request a booking, please send your ${missing}.`
      : `Para continuar con tu reserva, envíanos estos datos: ${missing}.`
  }
  if (state === "offered" && complete) {
    const summary = `${complete.tour} · ${complete.date} ${complete.time} · ${complete.client} · ${complete.pax} pax`
    reply = english
      ? `${summary}\nReply CONFIRM ${offer} if these details are correct.`
      : `${summary}\nResponde CONFIRMAR ${offer} si los datos son correctos.`
  }
  await client.batch([
    client
      .insert(receptionRequests)
      .values(request)
      .onConflictDoUpdate({
        target: receptionRequests.id,
        set: { details: request.details, status: state, updatedAt: now },
      }),
    processed,
    ...send(reply),
  ])
}

export async function processInbox(config: ReceptionConfig, organizationId: string) {
  const client = await db()
  const [messages, catalog] = await Promise.all([
    client
      .select()
      .from(receptionMessages)
      .where(
        and(
          eq(receptionMessages.organizationId, organizationId),
          isNull(receptionMessages.processedAt),
        ),
      )
      .orderBy(receptionMessages.receivedAt)
      .limit(6),
    client
      .select({ name: tours.name })
      .from(tours)
      .where(and(eq(tours.organizationId, organizationId), eq(tours.active, true))),
  ])
  const names = catalog.map(({ name }) => name)
  for (const message of messages) await processMessage(client, config, message, names)
}
