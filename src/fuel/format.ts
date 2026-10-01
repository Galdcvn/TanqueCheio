/** Formatos pt-BR. Estimativas sempre com "~" (RF: "toda estimativa aproximada"). */

function br(value: number, decimals: number): string {
  return value.toFixed(decimals).replace('.', ',');
}

export const fmtLiters = (v: number): string => `~${br(v, 1)} L`;
export const fmtKm = (v: number): string => `${br(v, 1)} km`;
export const fmtKmPrecise = (v: number): string => `${br(v, 2)} km`;
export const fmtConsumption = (v: number): string => `${br(v, 1)} km/l`;
export const fmtOdometer = (meters: number): string =>
  `${br(meters / 1000, 1)} km`;

/**
 * Aceita "11,6" e "11.6".
 *
 * String vazia (ou só espaços) precisa dar NaN, e não 0: `Number('')` é 0, o
 * que faria um campo em branco passar pela validação "maior que zero" e
 * registrar um abastecimento de 0 litros. Por isso o caso vazio é tratado
 * antes.
 */
export function parseDecimal(input: string): number {
  const cleaned = input.trim().replace(',', '.').replace(/\s/g, '');
  if (cleaned === '') return NaN;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

export function formatDateTime(epochMs: number): string {
  const d = new Date(epochMs);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${min}`;
}