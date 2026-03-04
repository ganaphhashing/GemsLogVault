/**
 * Global currency / quantity precision utilities.
 * All monetary and quantity values MUST pass through these before display.
 */

export const CALC_LIMIT = 1_000_000_000; // 10^9
export const CALC_LIMIT_MSG = 'The values have crossed the calculations display limit of 10\u2079.';

/** Round to exactly 2 decimal places (prevents 20.0998... issues) */
export function roundCurrency(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Round a quantity to 2 decimal places */
export function roundQty(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Format as Indian Rupees, always 2 decimal places. e.g. ₹20.10 */
export function formatINR(n: number): string {
  const r = roundCurrency(n);
  return '₹' + r.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Format a quantity — trims trailing zeros but max 2 decimals. e.g. 2, 2.5, 2.50 */
export function formatQty(n: number, unit?: string): string {
  const r = roundQty(n);
  const str = r.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return unit ? `${str} ${unit}` : str;
}

/** Returns true if the absolute value exceeds 10^9 */
export function isOverLimit(n: number): boolean {
  return Math.abs(n) > CALC_LIMIT;
}

/** Clamp to the calc limit if exceeded */
export function safeCalc(n: number): number {
  if (isOverLimit(n)) return n < 0 ? -CALC_LIMIT : CALC_LIMIT;
  return roundCurrency(n);
}
