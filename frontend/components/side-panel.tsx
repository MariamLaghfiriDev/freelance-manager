"use client";

import { useEffect, useId, useRef } from "react";

/**
 * The one form container in the app (roadmap 4.4b).
 *
 * Every form used to be its own centred modal at its own width — max-w-md
 * for a task, max-w-lg for a project, max-w-2xl for an invoice — each with
 * its own header and its own footer buttons. They are all this panel now:
 * a column down the right on desktop, the whole screen on a phone, with the
 * main action and Cancel always in the same place at the bottom.
 *
 * It owns the chrome and the dialog behaviour; the caller passes the fields
 * as children and keeps its own state and submit.
 */
export function SidePanel({
  title,
  submitLabel,
  busy = false,
  onClose,
  onSubmit,
  children,
}: {
  title: string;
  /** The main button's label. It is always the submit button. */
  submitLabel: string;
  /** While true, Escape, Cancel and the backdrop are inert. */
  busy?: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  children: React.ReactNode;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  // Open with the first field focused, so typing starts where it should.
  useEffect(() => {
    const first = panelRef.current?.querySelector<HTMLElement>(
      "input, select, textarea",
    );
    first?.focus();
  }, []);

  // Escape closes — but not mid-save, so a request in flight can't be
  // abandoned half-done (the same rule as the confirm dialog).
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [busy, onClose]);

  return (
    <div className="fixed inset-0 z-50 print:hidden">
      {/* The page stays readable behind the panel on desktop; clicking the
          dimmed area closes, the same as Cancel. */}
      <button
        type="button"
        aria-hidden="true"
        tabIndex={-1}
        onClick={() => !busy && onClose()}
        className="absolute inset-0 hidden cursor-default bg-ink/25 sm:block"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="absolute inset-0 flex flex-col overflow-y-auto border-rule bg-paper sm:left-auto sm:w-[420px] sm:border-l sm:shadow-[0_24px_48px_-32px_rgba(27,37,80,0.45)]"
      >
        <div className="flex items-center justify-between gap-3 px-5 pt-5 sm:px-[26px] sm:pt-[26px]">
          <h2 id={titleId} className="font-display text-[22px] font-bold">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-ink hover:bg-ledger disabled:opacity-60"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        <form
          onSubmit={onSubmit}
          className="flex flex-1 flex-col gap-4 px-5 pt-[18px] pb-6 sm:px-[26px] sm:pb-[26px]"
        >
          {children}

          <div className="mt-auto flex gap-2.5 pt-2">
            <button
              type="submit"
              disabled={busy}
              className="h-12 flex-1 rounded-[9px] bg-ink text-[15px] font-semibold text-paper hover:bg-ink/90 disabled:opacity-60"
            >
              {busy ? "Saving…" : submitLabel}
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="h-12 rounded-[9px] border border-rule bg-paper px-[18px] text-[15px] font-semibold text-ink hover:bg-ledger disabled:opacity-60"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
