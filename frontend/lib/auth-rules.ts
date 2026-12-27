/**
 * The register form's rules, the same ones backend/src/auth/dto/register.dto.ts
 * enforces (roadmap 4.9), so a broken rule is pointed out next to its field
 * before anything is sent. The API still checks everything; these only save
 * a round trip and say it in plain words.
 *
 *   fullName  @IsString @IsNotEmpty @MaxLength(120)
 *   email     trimmed + lowercased, then @IsEmail
 *   password  @IsString @MinLength(8) @MaxLength(72)
 */
export const NAME_MAX = 120;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72;

/**
 * Close to class-validator's @IsEmail: one @, no spaces, and a domain with a
 * dot and a top-level part of at least two letters. Anything this lets
 * through that the API refuses still comes back as the API's own message.
 */
const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[a-z\u00a1-\uffff-]{2,}$/i;

export function nameError(name: string): string | undefined {
  const trimmed = name.trim();
  if (!trimmed) return "Enter your name.";
  if (trimmed.length > NAME_MAX) return `Use ${NAME_MAX} characters or fewer.`;
}

export function emailError(email: string): string | undefined {
  const trimmed = email.trim();
  if (!trimmed) return "Enter your email address.";
  if (!EMAIL.test(trimmed)) return "Enter an email address like name@example.com.";
}

export function newPasswordError(password: string): string | undefined {
  if (!password) return "Choose a password.";
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return `Use ${PASSWORD_MAX} characters or fewer.`;
}

/** Sign-in only needs something in each box; the API judges the rest. */
export function currentPasswordError(password: string): string | undefined {
  if (!password) return "Enter your password.";
}
