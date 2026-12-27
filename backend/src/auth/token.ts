/**
 * What a sign-in token carries.
 *
 * `pwd` is the account's passwordChangedAt, in milliseconds, at the moment
 * the token was signed (absent if the password was never changed). JwtStrategy
 * refuses a token whose `pwd` is older than the account's current value, which
 * is how a password change signs out every earlier session.
 *
 * Why not compare the standard `iat`? It is in whole seconds, so a token
 * signed in the same second as the change would be neither clearly before
 * nor after it.
 */
export interface JwtPayload {
  sub: string;
  email: string;
  pwd?: number;
}

export function payloadFor(user: {
  id: string;
  email: string;
  passwordChangedAt?: Date | null;
}): JwtPayload {
  const payload: JwtPayload = { sub: user.id, email: user.email };
  if (user.passwordChangedAt) payload.pwd = user.passwordChangedAt.getTime();
  return payload;
}

/** True if the token was signed before the account's last password change. */
export function signedBeforePasswordChange(
  payload: JwtPayload,
  passwordChangedAt: Date | null | undefined,
): boolean {
  if (!passwordChangedAt) return false;
  return (payload.pwd ?? 0) < passwordChangedAt.getTime();
}
