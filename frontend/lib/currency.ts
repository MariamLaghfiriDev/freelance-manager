/**
 * Currencies (roadmap 5.4).
 *
 * The same list as the API's backend/src/common/currency/currency.ts, which
 * is what checks it: add a code to both. Every invoice and project carries
 * its own currency; the account's setting is only the default for new ones,
 * so changing it never changes how an existing invoice reads or prints.
 */
export const CURRENCIES = [
  "MAD",
  "EUR",
  "USD",
  "GBP",
  "CAD",
  "CHF",
  "AED",
  "SAR",
  "XOF",
  "TND",
  "DZD",
] as const;

export const DEFAULT_CURRENCY = "MAD";

/** "EUR — Euro", for the dropdowns. */
const NAMES = new Intl.DisplayNames(["en"], { type: "currency" });
export const currencyLabel = (code: string) => `${code} — ${NAMES.of(code) ?? code}`;

/** One amount in one currency. A total across currencies is a list of these. */
export interface MoneyTotal {
  currency: string;
  amount: number;
}

/**
 * Add up amounts per currency, never across: [{50 EUR}, {20 MAD}, {30 EUR}]
 * is 80 EUR and 20 MAD. Summed in cents so 0.1 + 0.2 is 0.30; currencies
 * that come to zero are left out, so "nothing" is an empty list.
 */
export function sumByCurrency(items: { amount: number; currency: string }[]): MoneyTotal[] {
  const cents = new Map<string, number>();
  for (const { amount, currency } of items) {
    cents.set(currency, (cents.get(currency) ?? 0) + Math.round(amount * 100));
  }
  return [...cents]
    .filter(([, c]) => c !== 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, c]) => ({ currency, amount: c / 100 }));
}

/** The account's own currency first, then the others alphabetically. */
export function preferredFirst(totals: MoneyTotal[], preferred: string): MoneyTotal[] {
  return [...totals].sort((a, b) =>
    a.currency === preferred ? -1 : b.currency === preferred ? 1 : a.currency.localeCompare(b.currency),
  );
}
