"use server"

import { and, eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { db } from "@/db"
import { receptionRequests } from "@/db/schema"
import { requireSession } from "@/lib/auth/server"
import { receptionConfig } from "@/lib/recepcionista/config"
import { decidirDisponibilidad } from "@/lib/recepcionista/disponibilidad"
import { completeDetails, queueReply, readDetails } from "@/lib/recepcionista/solicitudes"

export async function decideReceptionAvailability(form: FormData) {
  const [session, config] = await Promise.all([requireSession(), receptionConfig()])
  if (
    session.organizationId !== config.organizationId ||
    session.email.trim().toLowerCase() !== config.approver
  )
    return
  const id = form.get("id")
  const action = form.get("action")
  if (
    typeof id !== "string" ||
    !/^[a-f0-9-]{36}$/.test(id) ||
    (action !== "approve" && action !== "decline")
  )
    return
  const client = await db()
  const where = and(
    eq(receptionRequests.id, id),
    eq(receptionRequests.organizationId, session.organizationId),
    eq(receptionRequests.status, "approval"),
  )
  const [row] = await client.select().from(receptionRequests).where(where).limit(1)
  if (!row) return
  const { details } = readDetails(row)
  const departure = completeDetails(details)
  if (!departure || decidirDisponibilidad(departure.date, departure.time) !== "requiere-aprobacion")
    return
  const status = action === "approve" ? "approved" : "review"
  const [changed] = await client
    .update(receptionRequests)
    .set({ status, updatedAt: Date.now() })
    .where(where)
    .returning({ id: receptionRequests.id })
  if (changed && action === "decline" && row.phone) {
    await queueReply(
      client,
      session.organizationId,
      `declined:${id}`,
      row.phone,
      details?.language === "en"
        ? "We could not confirm availability for this tour."
        : "No pudimos confirmar disponibilidad para este tour.",
    )
  }
  revalidatePath("/reservas/recepcionista")
}
