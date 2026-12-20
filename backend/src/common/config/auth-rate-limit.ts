/**
 * How many sign-in or sign-up attempts one IP gets per minute.
 *
 * 5 is the right number in production: far above what a person does, far
 * below what password guessing needs. It is in the way of an end-to-end
 * test suite, though, which signs in as several accounts in a row, so
 * `AUTH_RATE_LIMIT` can raise it for a local run. Nothing sets it in
 * production, and the default there stays 5.
 *
 * This is read per request rather than once at import: `@Throttle` is
 * evaluated while the module graph is still loading, before ConfigModule
 * has read .env, so a value captured then would miss the file.
 */
export const AUTH_RATE_TTL_MS = 60_000;

export const DEFAULT_AUTH_RATE_LIMIT = 5;

export function authRateLimit(): number {
  const raw = process.env.AUTH_RATE_LIMIT;
  if (raw === undefined || raw.trim() === '') return DEFAULT_AUTH_RATE_LIMIT;
  const parsed = Number(raw);
  // A limit of 0 or less would lock everyone out, and a typo should not
  // silently disable sign-in: fall back to the safe number either way.
  if (!Number.isInteger(parsed) || parsed < 1) return DEFAULT_AUTH_RATE_LIMIT;
  return parsed;
}
