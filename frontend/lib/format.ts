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
