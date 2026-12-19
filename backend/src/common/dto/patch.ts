/**
 * PATCH semantics, in one place (roadmap 3.12).
 *
 * An omitted field means "leave it alone"; `null` means "clear it". The
 * clearable fields get that for free, because `@IsOptional()` skips its
 * validators for `null` as well as `undefined`.
 *
 * Required fields must not inherit that leniency, or `fullName: null` sails
 * past validation and fails in the database as a 500. They are left out of
 * `PartialType(OmitType(...))` and re-declared with `@ValidateIf(whenSent)`,
 * which skips only `undefined` — so `null` is checked, and rejected, as a 400.
 */
export const whenSent = (_object: unknown, value: unknown): boolean =>
  value !== undefined;
