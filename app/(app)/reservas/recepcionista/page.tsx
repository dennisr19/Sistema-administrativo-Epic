import { and, desc, eq, inArray } from "drizzle-orm"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { db } from "@/db"
import { receptionMessages, receptionOutbox, receptionRequests } from "@/db/schema"
import { requireSession } from "@/lib/auth/server"
import { receptionConfig } from "@/lib/recepcionista/config"
import { readDetails } from "@/lib/recepcionista/solicitudes"
import { decideReceptionAvailability } from "./actions"

export default async function ReceptionPage() {
  const [session, config] = await Promise.all([requireSession(), receptionConfig()])
  const client = await db()
  const organizationId = session.organizationId
  const [queue, delivery] = await Promise.all([
    client
      .select()
      .from(receptionRequests)
      .where(
        and(
          eq(receptionRequests.organizationId, organizationId),
          inArray(receptionRequests.status, ["approval", "review"]),
        ),
      )
      .orderBy(desc(receptionRequests.updatedAt))
      .limit(40),
    client
      .select()
      .from(receptionOutbox)
      .where(
        and(
          eq(receptionOutbox.organizationId, organizationId),
          inArray(receptionOutbox.status, ["review", "sending"]),
        ),
      )
      .orderBy(desc(receptionOutbox.createdAt))
      .limit(20),
  ])
  const sources = queue
    .map((row) => readDetails(row).source)
    .filter((id): id is string => Boolean(id))
  const messages = sources.length
    ? await client
        .select({
          id: receptionMessages.id,
          channel: receptionMessages.channel,
          body: receptionMessages.body,
        })
        .from(receptionMessages)
        .where(
          and(
            eq(receptionMessages.organizationId, organizationId),
            inArray(receptionMessages.id, sources),
          ),
        )
    : []
  const byId = new Map(messages.map((message) => [message.id, message]))
  const canApprove =
    organizationId === config.organizationId &&
    session.email.trim().toLowerCase() === config.approver
  return (
    <div className="mx-auto h-full w-full max-w-5xl space-y-6 overflow-y-auto px-4 py-5 sm:px-6">
      <header className="space-y-2">
        <Link href="/reservas" className="text-sm text-muted-foreground underline">
          Reservas
        </Link>
        <h1 className="text-2xl font-semibold">Recepcionista</h1>
      </header>
      {!config.organizationId && <p>La integración todavía no está configurada.</p>}
      {!queue.length && <p>Sin solicitudes para revisar.</p>}
      <ul className="space-y-3">
        {queue.map((row) => {
          const { details, source } = readDetails(row)
          const message = source ? byId.get(source) : undefined
          return (
            <li key={row.id} className="space-y-2 rounded-lg border p-4">
              <h2 className="font-semibold">
                {details?.tour ?? "Solicitud sin tour identificado"}
              </h2>
              <p className="text-sm">
                {row.status === "approval"
                  ? "Pendiente de Dennis"
                  : message?.channel === "gmail"
                    ? "Correo para revisar"
                    : "Revisión del equipo"}
              </p>
              <p className="text-sm text-muted-foreground">
                {[
                  details?.client,
                  details?.date,
                  details?.time,
                  details?.pax && `${details.pax} pasajeros`,
                  row.phone && `+${row.phone}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {message?.body && (
                <details className="text-sm">
                  <summary>Ver mensaje recibido</summary>
                  <p className="mt-2 whitespace-pre-wrap break-words">{message.body}</p>
                </details>
              )}
              {row.status === "approval" && canApprove && (
                <form action={decideReceptionAvailability} className="flex flex-wrap gap-2">
                  <input type="hidden" name="id" value={row.id} />
                  <Button type="submit" name="action" value="approve">
                    Aprobar disponibilidad
                  </Button>
                  <Button type="submit" name="action" value="decline" variant="outline">
                    Rechazar
                  </Button>
                </form>
              )}
            </li>
          )
        })}
      </ul>
      {delivery.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Mensajes de WhatsApp para revisar</h2>
          <ul className="space-y-2">
            {delivery.map((item) => (
              <li key={item.id} className="rounded-lg border p-3 text-sm">
                +{item.phone} · {item.body}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
