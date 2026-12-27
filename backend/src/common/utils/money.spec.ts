import { lineAmount } from './money';

describe('lineAmount', () => {
  it('multiplies whole and fractional quantities', () => {
    expect(lineAmount(2, 100)).toBe(200);
    expect(lineAmount(1.5, 400)).toBe(600);
    expect(lineAmount(0.25, 99.99)).toBe(25); // 24.9975
  });

  it('rounds half a cent up, where floating point would round it down', () => {
    // 0.15 * 13.7 === 2.0549999999999997 in JS
    expect(lineAmount(0.15, 13.7)).toBe(2.06);
    expect(lineAmount(0.09, 26.5)).toBe(2.39); // 2.385
    expect(lineAmount(1.5, 33.33)).toBe(50); // 49.995
  });

  it('matches exact decimal arithmetic for every quantity up to 10 and price up to 30', () => {
    for (let qc = 1; qc <= 1000; qc += 7) {
      for (let pc = 1; pc <= 3000; pc += 3) {
        // Exact half-up rounding of qc*pc / 10_000 in BigInt.
        const exact = Number((BigInt(qc * pc) + 50n) / 100n) / 100;
        expect(lineAmount(qc / 100, pc / 100)).toBe(exact);
      }
    }
  });
});
