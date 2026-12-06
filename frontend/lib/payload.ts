import { AxiosError } from "axios";

/**
 * Drops empty strings, `null` and `undefined` from a request body.
 *
 * The API validates with `whitelist` + `forbidNonWhitelisted`, so an optional
 * field sent as "" fails its own rule — `email: ""` is rejected by `@IsEmail`
 * rather than treated as "no email". Optional fields have to be left out
 * entirely instead.
 *
 * Note for PATCH: an omitted field means "leave unchanged", so blanking a
 * field in an edit form will not clear it on the server. Clearing a value
 * needs explicit support in the API (not in this phase).
 */
export function stripEmpty<T extends Record<string, unknown>>(
  body: T,
): Partial<T> {
  return Object.fromEntries(
    Object.entries(body).filter(
      ([, value]) => value !== "" && value !== null && value !== undefined,
    ),
  ) as Partial<T>;
}

/**
 * The message the API sent, falling back to a generic one.
 *
 * Nest's ValidationPipe returns `message` as a string or an array of strings
 * ("endDate must not be before startDate", "email must be an email"), which is
 * far more useful than "Failed to save…". Step 3.11 rolls this out everywhere.
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  const message = (
    error as AxiosError<{ message?: string | string[] }> | undefined
  )?.response?.data?.message;
  if (Array.isArray(message) && message.length > 0) return message.join(", ");
  if (typeof message === "string" && message) return message;
  return fallback;
}
