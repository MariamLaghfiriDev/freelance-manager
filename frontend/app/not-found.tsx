import Link from "next/link";
import { Logo } from "@/components/Logo";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-5 py-20 text-center">
      <Logo />
      <h1 className="mt-6 font-display text-3xl font-bold">This page doesn&apos;t exist</h1>
      <p className="text-ink-soft">The link may be old, or the address mistyped.</p>
      <Link href="/" className="mt-2 rounded-lg bg-ink px-5 py-3 font-medium text-paper">
        Go to the home page
      </Link>
    </main>
  );
}
