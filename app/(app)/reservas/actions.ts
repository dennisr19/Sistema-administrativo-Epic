"use server"

import { updateTag } from "next/cache"
import { redirect } from "next/navigation"

import { saveReservation } from "@/db/mutations/reservations"
import { requireSession } from "@/lib/auth/server"
import { tags } from "@/lib/cache-tags"
import { registrar } from "@/lib/observe"
import { type ReservationFormState, reservationInputSchema } from "@/lib/reservation-input"

export async function saveReservationAction(
  _previous: ReservationFormState,
  formData: FormData,
): Promise<ReservationFormState> {
  const inicio = Date.now()
  const { organizationId, email } = await requireSession()

  const raw = Object.fromEntries(formData)
  const modo = raw.id ? "editar" : "crear"
  const rastro = { modo, id: raw.id || undefined, usuario: email }
  registrar("reserva:guardar:inicio", rastro)
  const parsed = reservationInputSchema.safeParse({
    ...raw,
    paymentPending: raw.paymentPending === "true",
  })

  if (!parsed.success) {
    const errors: Record<string, string> = {}
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form")
      errors[key] ??= issue.message
    }
    registrar("reserva:guardar:invalida", { ...rastro, campos: Object.keys(errors) })
    return { status: "error", message: "Revisa los campos indicados.", errors }
  }

  let saved: { id: string }[]
  try {
    saved = await saveReservation(organizationId, parsed.data)
  } catch (error) {
    registrar("reserva:guardar:error", {
      ...rastro,
      ms: Date.now() - inicio,
      error: String(error instanceof Error ? error.stack : error),
    })
    return { status: "error", message: "No pudimos guardar la reserva. Intenta nuevamente." }
  }

  if (!saved.length) {
    registrar("reserva:guardar:no-existe", { ...rastro, ms: Date.now() - inicio })
    return { status: "error", message: "La reserva ya no existe." }
  }
  registrar("reserva:guardar:ok", { ...rastro, id: saved[0].id, ms: Date.now() - inicio })

  // Una sola etiqueta cubre todo lo cacheado que deriva de reservas: los
  // reportes, la cobertura del historial, los avisos de la campana y los
  // conteos de uso de Configuración.
  //
  // `updateTag` y no `revalidateTag`: dentro de una Server Action es el que
  // da lectura de la propia escritura, así que quien acaba de guardar ve su
  // cambio de una y no cuando expire la entrada.
  updateTag(tags.reservations(organizationId))
  // Sin `refresh()`: el navegador ya no guarda pantallas (sin `staleTimes`),
  // así que el redirect pide /reservas fresca de todos modos. El `refresh()`
  // agregaba un GET /reservas en paralelo al redirect, y en producción era
  // justo el request que se colgaba (522) después de guardar.
  // El redirect corta la ejecución: el form nunca ve un estado de "éxito"
  // que mostrar. La bandera en la URL es lo que le dice a la lista, ya del
  // otro lado, que muestre la confirmación — la lee una vez y la limpia.
  // El valor de la bandera es la llave del borrador que hay que descartar:
  // `new` al crear, el id al editar.
  const flag = parsed.data.id ? "actualizada" : "creada"
  redirect(`/reservas?${flag}=${parsed.data.id ?? "new"}`)
}
