"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import toast from "react-hot-toast";
import { showApiError } from "@/lib/api-error";
import { AxiosError } from "axios";

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  // A 409 is worth more than a toast: it tells you to sign in instead.
  const [emailTaken, setEmailTaken] = useState(false);
  const nameId = useId();
  const emailId = useId();
  const passwordId = useId();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setEmailTaken(false);
    try {
      await register(fullName, email, password);
      toast.success("Account created! Please sign in.");
      router.push("/login");
    } catch (err) {
      if ((err as AxiosError).response?.status === 409) {
        setEmailTaken(true);
        return;
      }
      // The API says what is actually wrong, e.g. "password must be longer
      // than or equal to 8 characters" or "Email already exists" — guessing
      // at a taken email was wrong whenever the API was simply unreachable.
      showApiError(err, "Could not create the account. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f5f4f2] px-4">
      <div className="w-full max-w-sm">

        {/* Brand */}
        <div className="mb-8 text-center">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#c8a97e] mb-4">
            <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 7h18M3 12h18M3 17h10" />
            </svg>
          </div>
          <h1 className="text-[22px] font-semibold text-gray-900 tracking-tight">Create account</h1>
          <p className="mt-1 text-sm text-gray-400">Start managing your freelance work</p>
        </div>

        {/* Card */}
        <div className="bg-white rounded-2xl shadow-md border border-gray-100 px-8 py-8">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-1.5">
              <label htmlFor={nameId} className="block text-[13px] font-medium text-gray-600">
                Full name <span className="text-red-400">*</span>
              </label>
              <input
                id={nameId}
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full border border-gray-200 bg-gray-50 rounded-lg px-3.5 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 outline-none focus:bg-white focus:border-[#c8a97e] focus:ring-2 focus:ring-[#c8a97e]/20 transition"
                placeholder="John Doe"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor={emailId} className="block text-[13px] font-medium text-gray-600">
                Email address <span className="text-red-400">*</span>
              </label>
              <input
                id={emailId}
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full border border-gray-200 bg-gray-50 rounded-lg px-3.5 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 outline-none focus:bg-white focus:border-[#c8a97e] focus:ring-2 focus:ring-[#c8a97e]/20 transition"
                placeholder="you@example.com"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor={passwordId} className="block text-[13px] font-medium text-gray-600">
                Password <span className="text-red-400">*</span>
              </label>
              <input
                id={passwordId}
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full border border-gray-200 bg-gray-50 rounded-lg px-3.5 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 outline-none focus:bg-white focus:border-[#c8a97e] focus:ring-2 focus:ring-[#c8a97e]/20 transition"
                placeholder="Min. 8 characters"
              />
            </div>

            {emailTaken && (
              <p role="alert" className="rounded-lg bg-due-soft px-3.5 py-2.5 text-[13px] text-due">
                An account with this email already exists.{" "}
                <Link href="/login" className="font-semibold underline">
                  Sign in
                </Link>
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#c8a97e] hover:bg-[#b8935f] active:bg-[#a67d4b] text-white font-medium py-2.5 rounded-lg text-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed mt-1"
            >
              {loading ? "Creating account…" : "Create account"}
            </button>
          </form>
        </div>

        <p className="mt-5 text-center text-sm text-gray-400">
          Already have an account?{" "}
          <Link href="/login" className="text-[#c8a97e] hover:text-[#b8935f] font-medium transition-colors">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
