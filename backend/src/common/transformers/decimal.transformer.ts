import { ValueTransformer } from 'typeorm';

/**
 * Postgres returns DECIMAL/NUMERIC columns as strings (to avoid precision
 * loss). This converts them back to numbers so the API always returns
 * `1500.5` instead of `"1500.50"`.
 */
export const decimalTransformer: ValueTransformer = {
  to: (value?: number | null) => value,
  from: (value?: string | null) =>
    value === null || value === undefined ? value : parseFloat(value),
};
