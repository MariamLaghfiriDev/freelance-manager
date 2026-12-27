import type { Metadata } from "next";
import { safeNext } from "@/lib/next-path";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Create your account" };

/** See app/login/page.tsx: `next` is checked here and carried to sign-in. */
export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { next } = await searchParams;
  return <RegisterForm next={safeNext(next)} />;
}
