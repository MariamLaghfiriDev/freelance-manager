import Link from "next/link";

/**
 * What a detail page shows when its record is gone (roadmap 3.11).
 *
 * A 404 is an answer, not a failure: it gets the page itself and a way back
 * to the list, instead of an error toast over an empty screen.
 */
export function NotFoundPanel({
  item,
  backHref,
  backLabel,
}: {
  item: string;
  backHref: string;
  backLabel: string;
}) {
  return (
    <div className="mx-auto max-w-md rounded-[14px] border border-rule bg-paper p-8 text-center">
      <h1 className="text-lg font-semibold text-ink">
        {`This ${item} doesn't exist or was deleted`}
      </h1>
      <p className="mt-2 text-sm text-ink-soft">
        It may have been removed, or the link may be wrong.
      </p>
      <Link
        href={backHref}
        className="mt-5 inline-flex h-11 items-center rounded-[9px] bg-ink px-4 text-sm font-semibold text-paper transition-opacity hover:opacity-90"
      >
        {backLabel}
      </Link>
    </div>
  );
}
