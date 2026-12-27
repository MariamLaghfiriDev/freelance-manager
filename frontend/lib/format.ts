/**
 * Money formatting, in one place.
 *
 * The API returns real numbers (decimal columns go through
 * `decimalTransformer`), so callers must not wrap values in `Number()`.
 * Always two decimals and a thousands separator, with the currency after
 * the amount: 1234.5 EUR reads as "1,234.50 EUR".
 *
 * The currency is a value, never a constant (roadmap 5.4): pass the
 * invoice's or the project's own `currency`, so an old invoice keeps reading
 * in the currency it was made in whatever the account's setting is now.
 */
const AMOUNT = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatMoney(value: number | null | undefined, currency: string): string {
  const amount = typeof value === "number" && Number.isFinite(value) ? value : 0;
  return `${AMOUNT.format(amount)} ${currency}`;
}

/**
 * quantity x unitPrice, rounded half-up to the cent — the same sum as the
 * API's `lineAmount()` (backend/src/common/utils/money.ts), so the editor's
 * live total is the total the save returns.
 *
 * Both values have at most 2 decimals, so in hundredths they are whole
 * numbers and their product is exact. Multiplying the decimals is not:
 * 0.15 * 13.7 is 2.0549999999999997, which would round to 2.05, not 2.06.
 */
export function lineAmount(quantity: number, unitPrice: number): number {
  const product = Math.round(quantity * 100) * Math.round(unitPrice * 100);
  return Math.round(product / 100) / 100;
}

const QUANTITY = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/** A line's quantity as written on an invoice: "2", "1.5", "0.25", "1,000". */
export function formatQuantity(value: number | null | undefined): string {
  return QUANTITY.format(typeof value === "number" && Number.isFinite(value) ? value : 0);
}

/**
 * One date format for the whole app (roadmap 4.4b): "20 Dec 2026".
 *
 * `toLocaleDateString()` with no arguments followed the browser's locale, so
 * the same due date read 12/31/2026 on one machine and 31/12/2026 on
 * another, and the print view used a third format again. Day-month-year with
 * a short month name has no such ambiguity.
 *
 * Dates from the API are plain `YYYY-MM-DD` columns; parsing those as UTC
 * and reading them back in UTC keeps a date from sliding a day in a negative
 * timezone offset.
 */
const DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return DATE.format(date);
}
