/**
 * One status colour mapping for the whole app (roadmap 4.1).
 *
 * design/README.md gives four tones, and every status in the app belongs to
 * exactly one of them. Pages used to keep their own maps, which is how the
 * same "in progress" ended up blue on one page and yellow on another.
 */
export type StatusTone = "neutral" | "mark" | "paid" | "due";

const TONES: Record<string, StatusTone> = {
  // neutral: nothing has happened to it yet
  draft: "neutral",
  todo: "neutral",
  pending: "neutral",
  cancelled: "neutral",
  // mark: under way
  sent: "mark",
  in_progress: "mark",
  // paid: finished
  paid: "paid",
  done: "paid",
  completed: "paid",
  // due: needs attention
  overdue: "due",
};

/**
 * Pill backgrounds and text, in the tokens. `mark` keeps its text in ink.
 *
 * Neutral is drawn rather than filled: `ledger` is the page's own background,
 * so a filled neutral pill made "Draft" look like plain text with no pill at
 * all. A `paper` fill with a `rule` outline reads as a pill on both the page
 * and the panels, and ink-soft on paper is 7.2:1.
 */
const PILL: Record<StatusTone, string> = {
  neutral: "bg-paper border border-rule text-ink-soft",
  mark: "bg-mark text-ink",
  paid: "bg-paid-soft text-paid",
  due: "bg-due-soft text-due",
};

const LABELS: Record<string, string> = {
  draft: "Draft",
  sent: "Sent",
  paid: "Paid",
  overdue: "Overdue",
  todo: "To do",
  in_progress: "In progress",
  done: "Done",
  pending: "Pending",
  completed: "Completed",
  cancelled: "Cancelled",
};

export function statusTone(status: string): StatusTone {
  return TONES[status] ?? "neutral";
}

/** The classes for a status pill: rounded, 12px, weight 600, plus the tone. */
export function statusPill(status: string): string {
  return `inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${PILL[statusTone(status)]}`;
}

/** Just the colours, for something that is not pill-shaped. */
export function statusColors(status: string): string {
  return PILL[statusTone(status)];
}

export function statusLabel(status: string): string {
  return LABELS[status] ?? status;
}
