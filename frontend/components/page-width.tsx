/**
 * The one container every signed-in page sits in (roadmap 4.4b).
 *
 * Each page used to set its own `max-w-*` — 3xl on the invoice, 4xl on the
 * project, 5xl on the lists — so the page title started at a different place
 * on every page and never lined up with the logo above it. There is one
 * width now, shared by the top bar and the page body, and a page that wants
 * a narrower column (an invoice document) centres it inside this one rather
 * than narrowing the container itself.
 */
export const PAGE_WIDTH = "mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8";

/** The same thing as an element, for pages that need a wrapper of their own. */
export function PageWidth({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={`${PAGE_WIDTH} ${className}`}>{children}</div>;
}
