import { AxiosError } from "axios";
import toast from "react-hot-toast";

export const RATE_LIMIT_MESSAGE =
  "Too many attempts. Please wait a minute and try again.";
export const OFFLINE_MESSAGE =
  "Can't reach the server. Check that the API is running.";

/**
 * One id for every API error toast, so the axios interceptor and the page's
 * own catch block can't stack two copies of the same message.
 */
const TOAST_ID = "api-error";

/**
 * What actually went wrong, in the user's words.
 *
 * Three cases the old generic "Failed to save…" got wrong:
 *   429            — the rate limit, not a broken form;
 *   no response    — the API is down or unreachable, so "Email may already be
 *                    in use" was a guess about a request that never arrived;
 *   a response     — Nest already says what is wrong ("email must be an
 *                    email", "Invalid credentials"), as a string or an array.
 * `fallback` is only reached when the API answered without a message.
 */
export function apiErrorMessage(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  const err = error as
    | AxiosError<{ message?: string | string[] }>
    | undefined;

  if (err?.response?.status === 429) return RATE_LIMIT_MESSAGE;
  // A cancelled request isn't a failure anybody needs to hear about.
  if (!err?.response && err?.code !== "ERR_CANCELED") return OFFLINE_MESSAGE;

  const message = err?.response?.data?.message;
  // A 400 from Nest is one line per broken rule; commas run them together.
  if (Array.isArray(message) && message.length > 0) return message.join("\n");
  if (typeof message === "string" && message) return message;
  return fallback;
}

/** True when the API answered "no such record", which pages handle themselves. */
export function isNotFound(error: unknown): boolean {
  return (error as AxiosError | undefined)?.response?.status === 404;
}

/** Show that message as a toast, replacing any API error already on screen. */
export function showApiError(error: unknown, fallback?: string) {
  toast.error(apiErrorMessage(error, fallback), { id: TOAST_ID });
}
