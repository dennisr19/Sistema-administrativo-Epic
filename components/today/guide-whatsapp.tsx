"use client"

import { useState } from "react"
import type { Reservation } from "@/lib/reservation"

function destination(value?: string | null) {
  const digits = value?.replace(/[\s()-]/g, "") ?? ""
  const local = digits.replace(/^\+?506(?=\d{8}$)/, "")
  if (/^[2-8]\d{7}$/.test(local)) return `506${local}`
  if (!digits.startsWith("+506") && /^\+[1-9]\d{7,14}$/.test(digits)) return digits.slice(1)
  return null
}

export function GuideWhatsApp({ reservation: r }: { reservation: Reservation }) {
  const [note, setNote] = useState("")
  if (r.status !== "confirmed") return null
  const phone = destination(r.guidePhone)
  const message = [
    `Epic Adventures · ${r.code}`,
    `Hola, ${r.guide}. Esta es tu operación.`,
    `Tour: ${r.tour}`,
    `Fecha: ${r.date.split("-").reverse().join("/")}`,
    `Hora: ${r.time || "Por confirmar"}`,
    `Pasajeros: ${r.pax}`,
    r.hotel && `Hotel: ${r.hotel}`,
    r.pickup && `Recogida: ${r.pickup}`,
    r.driver && `Conductor: ${r.driver}`,
    note.trim() && `Nota: ${note.trim()}`,
    "Por favor, confirma que recibiste la operación.",
  ]
    .filter(Boolean)
    .join("\n")

  return (
    <details className="py-3 text-sm">
      <summary className="cursor-pointer font-semibold text-emerald-800">
        Enviar operación al guía por privado
      </summary>
      {!r.guide ? (
        <p>Asigna un guía antes de enviar.</p>
      ) : !phone ? (
        <p>
          Revisa el teléfono de {r.guide} en Configuración. Usa 8 dígitos para Costa Rica o el
          formato internacional con +.
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          <p>
            WhatsApp de {r.guide} · +{phone}
          </p>
          <label className="block font-medium">
            Nota para el guía (opcional)
            <textarea
              className="mt-1 block w-full rounded-lg border p-3 font-normal"
              rows={3}
              maxLength={500}
              placeholder="Ej. Recoger al grupo en la entrada principal."
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <p>La nota solo se incluye en este mensaje.</p>
          <p className="whitespace-pre-line rounded-lg bg-muted p-3">{message}</p>
          <p>Verifica el destinatario y pulsa Enviar en WhatsApp.</p>
          <a
            className="inline-block rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white"
            href={`https://wa.me/${phone}?text=${encodeURIComponent(message)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Abrir WhatsApp
          </a>
        </div>
      )}
    </details>
  )
}
