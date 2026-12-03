import Link from "next/link";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/"
      className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap font-display text-lg font-bold tracking-tight text-ink ${className}`}
    >
      {/* A folded invoice corner */}
      <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
        <path d="M5 2h11l6 6v16H5z" fill="var(--color-paper)" stroke="var(--color-ink)" strokeWidth="2" strokeLinejoin="round" />
        <path d="M16 2v6h6" fill="none" stroke="var(--color-ink)" strokeWidth="2" strokeLinejoin="round" />
        <path d="M9 14h9M9 18h6" stroke="var(--color-paid)" strokeWidth="2" strokeLinecap="round" />
      </svg>
      Freelance Manager
    </Link>
  );
}
