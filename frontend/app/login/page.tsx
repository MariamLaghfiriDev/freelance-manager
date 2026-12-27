import type { Metadata } from "next";
import { safeNext } from "@/lib/next-path";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

/**
 * A server page so it can read `?next=` before the first paint and hand the
 * form an already-checked destination (roadmap 4.9). Reading searchParams
 * makes this page render per request, which a sign-in page is anyway.
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { next } = await searchParams;
  return <LoginForm next={safeNext(next)} />;
}
