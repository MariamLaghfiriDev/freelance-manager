/**
 * Money formatting, in one place.
 *
 * The API returns real numbers now (decimal columns go through
 * `decimalTransformer`), so callers must not wrap values in `Number()` any
 * more. Always two decimals: an expense of 25.5 reads as $25.50.
 *
 * The currency symbol is still USD; roadmap step 3.9 switches it to MAD and
 * step 5.4 makes it a per-user setting. Change it here, not at call sites.
 */
export function formatMoney(value: number | null | undefined): string {
  const amount = typeof value === "number" && Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
