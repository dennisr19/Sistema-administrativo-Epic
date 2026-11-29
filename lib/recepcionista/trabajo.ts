import "server-only"

import { and, desc, eq, inArray, lt, sql } from "drizzle-orm"
import { revalidateTag } from "next/cache"
import { db } from "@/db"
import { saveReservation } from "@/db/mutations/reservations"
import {
  receptionJobLocks,
  receptionMessages,
  receptionOutbox,
  receptionRequests,
  reservations,
  tours,
} from "@/db/schema"
import { tags } from "@/lib/cache-tags"
import { reservationInputSchema } from "@/lib/reservation-input"
import { sendWhatsApp } from "./canales"
import type { ReceptionConfig } from "./config"
import { decidirDisponibilidad } from "./disponibilidad"
import { importGmail } from "./gmail"
import { completeDetails, processInbox, queueReply, readDetails } from "./solicitudes"

// Ventana mayor a cualquier mes de Meta y margen con respecto a los 1.000 envíos gratis.
const whatsappAttemptWindow = 32 * 24 * 60 * 60 * 1000
const whatsappAttemptLimit = 900

async function bookAuthorized(organizationId: string) {
  const client = await db()
  const rows = await client
    .select()
    .from(receptionRequests)
    .where(
      and(
        eq(receptionRequests.organizationId, organizationId),
        inArray(receptionRequests.status, ["authorized", "approved"]),
      ),
    )
    .orderBy(receptionRequests.updatedAt)
    .limit(6)
  for (const row of rows) {
    const { details } = readDetails(row)
    const input = completeDetails(details)
    const reservationId = `res_reception_${row.id}`
    const findReservation = () =>
      client
        .select({ code: reservations.code })
        .from(reservations)
        .where(
          and(eq(reservations.organizationId, organizationId), eq(reservations.id, reservationId)),
        )
        .limit(1)
    let [saved] = await findReservation()
    if (!saved) {
      const [tour] = input
        ? await client
            .select({ id: tours.id })
            .from(tours)
            .where(
              and(
                eq(tours.organizationId, organizationId),
                eq(tours.name, input.tour),
                eq(tours.active, true),
              ),
            )
            .limit(1)
        : []
      const decision = input && decidirDisponibilidad(input.date, input.time)
      if (!input || !tour || decision === "salida-pasada" || decision === "fecha-invalida") {
        await client
          .update(receptionRequests)
          .set({ status: "review", updatedAt: Date.now() })
          .where(eq(receptionRequests.id, row.id))
        continue
      }
      if (row.status === "authorized" && decision === "requiere-aprobacion") {
        await client.batch([
          client
            .update(receptionRequests)
            .set({ status: "approval", updatedAt: Date.now() })
            .where(eq(receptionRequests.id, row.id)),
          ...(row.phone
            ? [
                queueReply(
                  client,
                  organizationId,
                  `approval:${row.id}`,
                  row.phone,
                  details?.language === "en"
                    ? "Your booking is pending Dennis's approval."
                    : "Tu reserva queda pendiente de la aprobación de Dennis.",
                ),
              ]
            : []),
        ])
        continue
      }
      const parsed = reservationInputSchema.parse({
        ...input,
        paymentPending: true,
        notes: "Reserva recibida por el recepcionista de Epic Adventures.",
      })
      await saveReservation(organizationId, parsed, reservationId)
      const result = await findReservation()
      saved = result[0]
      if (!saved) throw new Error("La reserva guardada no se pudo consultar")
    }
    revalidateTag(tags.reservations(organizationId), { expire: 0 })
    const reply =
      details?.language === "en"
        ? `Your booking with Epic Adventures is confirmed. Booking code: ${saved.code}.`
        : `Tu reserva con Epic Adventures está confirmada. Código: ${saved.code}.`
    await client.batch([
      client
        .update(receptionRequests)
        .set({ status: "booked", updatedAt: Date.now() })
        .where(eq(receptionRequests.id, row.id)),
      ...(row.phone
        ? [queueReply(client, organizationId, `booked:${row.id}`, row.phone, reply)]
        : []),
    ])
  }
}

async function sendOutbox(config: ReceptionConfig, organizationId: string) {
  if (!config.waToken || !config.waNumberId || !config.graphVersion) return
  const client = await db()
  const rows = await client
    .select()
    .from(receptionOutbox)
    .where(
      and(
        eq(receptionOutbox.organizationId, organizationId),
        eq(receptionOutbox.status, "pending"),
      ),
    )
    .orderBy(receptionOutbox.createdAt)
    .limit(12)
  for (const row of rows) {
    const [last] = await client
      .select({ at: receptionMessages.receivedAt })
      .from(receptionMessages)
      .where(
        and(
          eq(receptionMessages.organizationId, organizationId),
          eq(receptionMessages.channel, "whatsapp"),
          eq(receptionMessages.phone, row.phone),
        ),
      )
      .orderBy(desc(receptionMessages.receivedAt))
      .limit(1)
    const pending = and(eq(receptionOutbox.id, row.id), eq(receptionOutbox.status, "pending"))
    const now = Date.now()
    if (!last || now - last.at >= 24 * 60 * 60 * 1000) {
      await client.update(receptionOutbox).set({ status: "review" }).where(pending)
      continue
    }

    // Se reserva el cupo en la misma escritura para contar hasta los envíos de resultado incierto.
    const [claimed] = await client
      .update(receptionOutbox)
      .set({ status: "sending", attemptedAt: now })
      .where(
        and(
          pending,
          sql`(
        SELECT count(*) FROM ${receptionOutbox}
        WHERE ${receptionOutbox.organizationId} = ${organizationId}
          AND ${receptionOutbox.attemptedAt} >= ${now - whatsappAttemptWindow}
      ) < ${whatsappAttemptLimit}`,
        ),
      )
      .returning({ id: receptionOutbox.id })
    if (!claimed) {
      await client.update(receptionOutbox).set({ status: "review" }).where(pending)
      continue
    }

    let status: typeof row.status = "sent"
    try {
      await sendWhatsApp(config, row.phone, row.body)
    } catch {
      status = "review"
    }
    await client.update(receptionOutbox).set({ status }).where(eq(receptionOutbox.id, claimed.id))
  }
}

export async function runReception(config: ReceptionConfig, organizationId: string) {
  const client = await db()
  const token = crypto.randomUUID()
  const now = Date.now()
  const expiresAt = now + 10 * 60 * 1000
  const [lock] = await client
    .insert(receptionJobLocks)
    .values({ organizationId, token, expiresAt })
    .onConflictDoUpdate({
      target: receptionJobLocks.organizationId,
      set: { token, expiresAt },
      setWhere: lt(receptionJobLocks.expiresAt, now),
    })
    .returning({ token: receptionJobLocks.token })
  if (!lock) return
  try {
    const errors: unknown[] = []
    for (const task of [
      () => importGmail(config, organizationId),
      () => processInbox(config, organizationId),
      () => bookAuthorized(organizationId),
      () => sendOutbox(config, organizationId),
    ]) {
      try {
        await task()
      } catch (error) {
        errors.push(error)
      }
    }
    if (errors.length) throw new AggregateError(errors, "Falló una tarea del recepcionista")
  } finally {
    await client
      .delete(receptionJobLocks)
      .where(
        and(
          eq(receptionJobLocks.organizationId, organizationId),
          eq(receptionJobLocks.token, token),
        ),
      )
  }
}
