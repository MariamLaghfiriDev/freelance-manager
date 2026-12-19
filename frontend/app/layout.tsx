import type { Metadata } from "next";
import { Toaster } from "react-hot-toast";
import { AuthProvider } from "@/lib/auth-context";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/instrument-sans";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Freelance Manager — from first brief to paid invoice",
    template: "%s · Freelance Manager",
  },
  description:
    "Keep clients, projects, tasks, expenses and invoices in one place, and see what you've earned and what's still owed.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <AuthProvider>
          {children}
          <Toaster
            position="top-right"
            toastOptions={{
              duration: 3000,
              style: {
                borderRadius: "8px",
                fontSize: "14px",
                maxWidth: "26rem",
                // A 400 lists one rule per line; without this they collapse.
                whiteSpace: "pre-line",
              },
            }}
          />
        </AuthProvider>
      </body>
    </html>
  );
}
