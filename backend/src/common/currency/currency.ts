import { IsIn } from 'class-validator';

/**
 * The currencies an account, a project or an invoice can be in (roadmap 5.4).
 * One list, checked here and mirrored by the frontend's lib/currency.ts:
 * add a code to both.
 */
export const CURRENCIES = [
  'MAD',
  'EUR',
  'USD',
  'GBP',
  'CAD',
  'CHF',
  'AED',
  'SAR',
  'XOF',
  'TND',
  'DZD',
] as const;

export type Currency = (typeof CURRENCIES)[number];

/** Every account starts here, and so did every invoice before 5.4. */
export const DEFAULT_CURRENCY: Currency = 'MAD';

/** A currency column: three letters, never null, MAD for existing rows. */
export const CURRENCY_COLUMN = {
  type: 'varchar',
  length: 3,
  default: DEFAULT_CURRENCY,
} as const;

/** Validates one of CURRENCIES, with the list in the 400 message. */
export const IsCurrency = () =>
  IsIn([...CURRENCIES], {
    message: `currency must be one of: ${CURRENCIES.join(', ')}`,
  });
