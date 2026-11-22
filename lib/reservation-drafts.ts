import { create } from "zustand"

import type { ReservationDraft } from "@/lib/reservation-form"

/** `"new"` para la reserva que se está creando; el id para la que se edita. */
export type DraftKey = "new" | (string & {})

type DraftEntry = { draft: ReservationDraft; step: number }

type DraftStore = {
  drafts: Partial<Record<DraftKey, DraftEntry>>
  /** Aplica un cambio; si aún no hay borrador para `key`, parte de `base`. */
  change: (key: DraftKey, base: ReservationDraft, patch: Partial<ReservationDraft>) => void
  setStep: (key: DraftKey, base: ReservationDraft, step: number) => void
  discard: (key: DraftKey) => void
  discardAll: () => void
}

/**
 * Borradores de reserva, en memoria y fuera del árbol de React.
 *
 * Ciclo de vida:
 * - Sobreviven a desmontar el formulario: cambiar de pestaña del navegador,
 *   ir a otra pantalla del menú o un refresh de datos no los tocan.
 * - Se descartan por completo al cerrar el formulario (Volver/Cancelar), al
 *   guardar con éxito y al cerrar sesión. Una "Nueva reserva" después de
 *   cualquiera de esos tres arranca vacía.
 * - Nada se escribe en localStorage: con pasaportes adentro, el borrador no
 *   debe sobrevivir a la pestaña.
 *
 * Un borrador por llave: editar una reserva no pisa la nueva que quedó a
 * medias, ni al revés.
 */
export const useReservationDrafts = create<DraftStore>()((set) => ({
  drafts: {},
  change: (key, base, patch) =>
    set(({ drafts }) => {
      const entry = drafts[key] ?? { draft: base, step: 0 }
      return { drafts: { ...drafts, [key]: { ...entry, draft: { ...entry.draft, ...patch } } } }
    }),
  setStep: (key, base, step) =>
    set(({ drafts }) => {
      const entry = drafts[key] ?? { draft: base, step: 0 }
      return { drafts: { ...drafts, [key]: { ...entry, step } } }
    }),
  discard: (key) =>
    set(({ drafts }) => {
      if (!drafts[key]) return {}
      const { [key]: _, ...rest } = drafts
      return { drafts: rest }
    }),
  discardAll: () => set({ drafts: {} }),
}))

/** Para fuera de React: el toast de guardado y el cierre de sesión. */
export const discardDraft = (key: DraftKey) => useReservationDrafts.getState().discard(key)
export const discardAllDrafts = () => useReservationDrafts.getState().discardAll()
