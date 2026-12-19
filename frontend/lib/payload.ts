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
 * An edit form's PATCH body (roadmap 3.12).
 *
 * PATCH reads an absent field as "leave it alone", so `stripEmpty` can add a
 * value but never take one away. Here a field the user emptied is sent as
 * `null` instead — the API reads that as "clear it".
 *
 * Only the fields named in `clearable` may become null: the API answers 400
 * for a required field sent as null, and a form should never ask. Anything
 * else empty is dropped, exactly as `stripEmpty` would.
 */
export function toPatch<T extends Record<string, unknown>>(
  body: T,
  clearable: readonly (keyof T)[],
): Record<string, unknown> {
  const canClear = new Set<PropertyKey>(clearable as readonly PropertyKey[]);
  const entries: [string, unknown][] = [];
  for (const [key, value] of Object.entries(body)) {
    const empty = value === "" || value === null || value === undefined;
    if (!empty) entries.push([key, value]);
    else if (canClear.has(key)) entries.push([key, null]);
  }
  return Object.fromEntries(entries);
}
