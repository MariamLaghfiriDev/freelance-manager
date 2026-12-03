/** Round a monetary amount to 2 decimals (avoids 0.1 * 3 = 0.30000000000000004). */
export const roundMoney = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;
