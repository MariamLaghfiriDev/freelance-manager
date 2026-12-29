"use client";

import { useEffect, useId, useRef } from "react";

/**
 * The one dialog standing in front of every delete (roadmap 3.7).
 *
 * Render it only while a delete is pending; the caller owns the target. It
 * opens with Cancel focused and closes on Escape, so the safe way out is
 * always one key away — but neither works while `busy`, so a request in
 * flight can't be dismissed half-done.
 */
export function ConfirmDialog({
  title,
  message,
  confirmLabel = "Delete",
  busyLabel = "Deleting…",
  tone = "danger",
  busy = false,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  busyLabel?: string;
  /** Red for what can't be undone; ink for a reversible step (5.5). */
  tone?: "danger" | "neutral";
  busy?: boolean;
  onCancel: () => void;
  /** Leave out to only explain something: the dialog then offers Close. */
  onConfirm?: () => void;
}) {
  const titleId = useId();
  const messageId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) onCancel();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [busy, onCancel]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/30 p-4 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={messageId}
        className="my-auto w-full max-w-sm rounded-[14px] border border-rule bg-paper p-6 shadow-xl"
      >
        <h2 id={titleId} className="text-base font-semibold text-ink">
          {title}
        </h2>
        <p id={messageId} className="mt-2 text-sm leading-relaxed text-ink-soft">
          {message}
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="h-11 rounded-[9px] border border-rule bg-paper px-4 text-sm font-semibold text-ink-soft transition-colors hover:text-ink disabled:opacity-60"
          >
            {onConfirm ? "Cancel" : "Close"}
          </button>
          {onConfirm && (
            <button
              type="button"
              onClick={onConfirm}
              disabled={busy}
              className={`h-11 rounded-[9px] px-4 text-sm font-semibold text-paper transition-opacity hover:opacity-90 disabled:opacity-60 ${tone === "danger" ? "bg-due" : "bg-ink"}`}
            >
              {busy ? busyLabel : confirmLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
