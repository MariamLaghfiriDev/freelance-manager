/** Round a monetary amount to 2 decimals (avoids 0.1 * 3 = 0.30000000000000004). */
export const roundMoney = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

/**
 * quantity x unitPrice, rounded half-up to the cent.
 *
 * Both have at most 2 decimals, so in hundredths they are whole numbers and
 * their product is exact. Multiplying the decimals themselves is not:
 * 0.15 * 13.7 is 2.0549999999999997 in floating point, which rounds to 2.05
 * instead of 2.06. With whole quantities that never showed; with fractional
 * ones (roadmap 5.3) about 1 pair in 300 came out a cent off.
 * The frontend's invoice editor does the same sum, so its live total is the
 * total the API saves.
 */
export function lineAmount(quantity: number, unitPrice: number): number {
  const product = Math.round(quantity * 100) * Math.round(unitPrice * 100);
  return Math.round(product / 100) / 100;
}
