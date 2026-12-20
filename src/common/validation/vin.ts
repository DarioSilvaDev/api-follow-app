/**
 * VIN validation utilities - D-145 (Formato vigente).
 *
 * Reglas: únicamente formato. SIN dígito verificador, SIN allowlist WMI.
 * VIN = 17 caracteres, alfanuméricos con exclusión de I, O, Q.
 * El taller sólo carga los últimos 6 (segundo factor del reclamo): mismo
 * alfabeto, longitud 6.
 */

export const VIN_REGEX = /^[A-HJ-NPR-Z0-9]{17}$/;

export const VIN_LAST6_REGEX = /^[A-HJ-NPR-Z0-9]{6}$/;

/**
 * Normaliza VIN: trim + uppercase, sin espacios ni guiones.
 */
export function normalizeVin(vin: string): string {
  return vin.trim().replace(/[\s-]/g, '').toUpperCase();
}

/**
 * Normaliza los últimos 6 del VIN con la misma regla que el VIN completo.
 */
export function normalizeVinLast6(value: string): string {
  return normalizeVin(value);
}

/**
 * Valida formato de VIN: 17 chars [A-HJ-NPR-Z0-9]. SIN dígito verificador.
 */
export function isValidVin(vin: string): boolean {
  if (!vin || typeof vin !== 'string') return false;
  const normalized = normalizeVin(vin);
  return VIN_REGEX.test(normalized);
}

/**
 * Valida formato de los últimos 6 del VIN: 6 chars [A-HJ-NPR-Z0-9],
 * sin I, O, Q.
 */
export function isValidVinLast6(value: string): boolean {
  if (!value || typeof value !== 'string') return false;
  const normalized = normalizeVinLast6(value);
  return VIN_LAST6_REGEX.test(normalized);
}

/**
 * Sufijo efectivo de 6 del VIN: el guardado en `Vehicle.vinLast6` o, para
 * datos legacy, los últimos 6 del VIN completo. `null` si no hay ninguno.
 */
export function effectiveVinLast6(
  vinLast6: string | null,
  vin: string | null,
): string | null {
  const stored = vinLast6 ? normalizeVinLast6(vinLast6) : '';
  if (stored.length > 0) return stored;
  const full = vin ? normalizeVin(vin) : '';
  return full.length > 0 ? full.slice(-6) : null;
}
