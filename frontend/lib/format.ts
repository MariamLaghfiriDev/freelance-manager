/**
 * Money formatting, in one place.
 *
 * The API returns real numbers (decimal columns go through
 * `decimalTransformer`), so callers must not wrap values in `Number()`.
 * Always two decimals and a thousands separator, with the currency after
 * the amount: 1234.5 reads as "1,234.50 MAD".
 *
 * Roadmap 5.4 makes the currency a per-user setting; until then it is this
 * one constant. Change it here, never at a call site.
 */
export const CURRENCY = "MAD";

const AMOUNT = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatMoney(value: number | null | undefined): string {
  const amount = typeof value === "number" && Number.isFinite(value) ? value : 0;
  return `${AMOUNT.format(amount)} ${CURRENCY}`;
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
