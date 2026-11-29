const approvalWindowMs = 48 * 60 * 60 * 1_000

export function decidirDisponibilidad(date: string, time: string, now = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return "fecha-invalida"
  }

  // Costa Rica mantiene UTC-06:00 todo el año.
  const departure = Date.parse(`${date}T${time}:00-06:00`)
  if (
    !Number.isFinite(departure) ||
    new Date(departure - 6 * 60 * 60 * 1_000).toISOString().slice(0, 10) !== date
  ) {
    return "fecha-invalida"
  }

  const remaining = departure - now
  if (remaining <= 0) return "salida-pasada"
  if (remaining < approvalWindowMs) return "requiere-aprobacion"
  return "automatica"
}
