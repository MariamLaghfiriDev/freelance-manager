"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/confirm-dialog";

/**
 * Guard a half-filled form against being walked away from (roadmap 4.7).
 *
 * The invoice editor is the first page in this app where leaving loses real
 * work — a modal used to sit in front of the list, so there was nowhere to
 * navigate to. Two ways out need covering, and the browser only lets us
 * handle one of them its own way:
 *
 *   - closing the tab, or a reload: `beforeunload`, which can only ask with
 *     the browser's own wording;
 *   - a link inside the app: the App Router has no "route is changing"
 *     event, so clicks on internal anchors are caught in the capture phase
 *     before Next sees them, and the navigation is replayed with
 *     `router.push` once the question is answered.
 *
 * Modified clicks (new tab, download, another origin) are left alone: they
 * don't take this page away, so there is nothing to lose.
 */
export function useUnsavedChanges(dirty: boolean) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);

  // The click listener is registered once and reads the flag through a ref:
  // re-registering a capture listener on every keystroke would be a lot of
  // churn for a value it only needs at the moment of the click.
  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Older browsers need the assignment; none of them show our text.
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (!dirtyRef.current) return;
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const target = e.target as Element | null;
      const anchor = target?.closest?.("a");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.hasAttribute("download")) return;
      if (anchor.target && anchor.target !== "_self") return;

      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      const here = window.location.pathname + window.location.search;
      if (url.pathname + url.search === here) return;

      // Stop Next's own handler as well, which is on the anchor itself.
      e.preventDefault();
      e.stopPropagation();
      setPending(url.pathname + url.search);
    }
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  /** For a button that navigates (Cancel), which is not an anchor. */
  const leave = useCallback(
    (href: string) => {
      if (dirtyRef.current) setPending(href);
      else router.push(href);
    },
    [router],
  );

  const dialog = pending ? (
    <ConfirmDialog
      title="Leave without saving?"
      message="This invoice has changes that haven't been saved. Leaving now loses them."
      confirmLabel="Leave without saving"
      onCancel={() => setPending(null)}
      onConfirm={() => {
        // Clear the flag first: the push below must not be caught by the
        // same guard on the way out.
        dirtyRef.current = false;
        const href = pending;
        setPending(null);
        router.push(href);
      }}
    />
  ) : null;

  return { dialog, leave };
}
