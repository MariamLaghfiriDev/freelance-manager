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
