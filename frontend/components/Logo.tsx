import Link from "next/link";

/**
 * The mark on its own, for places that must not be a link — the invoice
 * document and the print view, where "Freelance Manager" is the issuer's
 * name on a piece of paper, not navigation (roadmap 4.4b).
 */
export function LogoMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true" className="shrink-0">
      {/* A folded invoice corner */}
      <path d="M5 2h11l6 6v16H5z" fill="var(--color-paper)" stroke="var(--color-ink)" strokeWidth="2" strokeLinejoin="round" />
      <path d="M16 2v6h6" fill="none" stroke="var(--color-ink)" strokeWidth="2" strokeLinejoin="round" />
      <path d="M9 14h9M9 18h6" stroke="var(--color-paid)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** The mark and the name, not a link. */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap font-display font-bold tracking-tight text-ink ${className}`}>
      <LogoMark />
      Freelance Manager
    </span>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/"
      className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap font-display text-lg font-bold tracking-tight text-ink ${className}`}
    >
      <LogoMark />
      Freelance Manager
    </Link>
  );
}
