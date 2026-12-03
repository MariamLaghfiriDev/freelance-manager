"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "@/components/Logo";
import { api, ApiError, money, session, type SessionUser } from "@/lib/api";

type Dashboard = {
  totalClients: number;
  projects: Record<"pending" | "in_progress" | "completed" | "cancelled", number>;
  invoices: Record<"draft" | "sent" | "paid" | "overdue", number>;
  totalRevenue: number;
  totalUnpaid: number;
  recentProjects: { id: string; title: string; status: string; client?: { fullName: string } }[];
  recentInvoices: {
    id: string;
    invoiceNumber: string;
    status: string;
    totalAmount: number;
    dueDate: string;
    client?: { fullName: string };
  }[];
};

const statusTone: Record<string, string> = {
  paid: "bg-paid-soft text-paid",
  completed: "bg-paid-soft text-paid",
  overdue: "bg-due-soft text-due",
  sent: "bg-mark/60 text-ink",
  in_progress: "bg-mark/60 text-ink",
};
const label = (s: string) => (s.charAt(0).toUpperCase() + s.slice(1)).replace("_", " ");

function Status({ value }: { value: string }) {
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${statusTone[value] ?? "bg-ledger text-ink-soft"}`}>
      {label(value)}
    </span>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session.token) {
      router.replace("/login");
      return;
    }
    api<Dashboard>("/dashboard")
      .then((d) => {
        setUser(session.user);
        setData(d);
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          session.clear();
          router.replace("/login");
        } else setError(err instanceof Error ? err.message : "Couldn't load the dashboard.");
      });
  }, [router]);

  function signOut() {
    session.clear();
    router.replace("/");
  }

  const activeProjects = data ? data.projects.in_progress + data.projects.pending : 0;

  return (
    <>
      <header className="border-b border-rule bg-paper">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-4 sm:px-8">
          <Logo />
          <div className="flex items-center gap-3 text-sm">
            {user && <span className="hidden text-ink-soft sm:inline">{user.fullName}</span>}
            <button onClick={signOut} className="rounded-md px-3 py-2 hover:bg-ledger">
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10 sm:px-8">
        <h1 className="font-display text-3xl font-bold tracking-tight">
          {user ? `Hello, ${user.fullName.split(" ")[0]}` : "Dashboard"}
        </h1>

        {error && (
          <p role="alert" className="mt-6 rounded-lg bg-due-soft px-4 py-3 text-due">
            {error}
          </p>
        )}

        {!data && !error && <p className="mt-6 text-ink-soft">Loading your numbers…</p>}

        {data && (
          <>
            <dl className="mt-8 grid gap-px overflow-hidden rounded-xl border border-rule bg-rule sm:grid-cols-2 lg:grid-cols-4">
              {[
                { k: "Earned", v: money(data.totalRevenue), note: `${data.invoices.paid} paid ${data.invoices.paid === 1 ? "invoice" : "invoices"}` },
                {
                  k: "Still owed",
                  v: money(data.totalUnpaid),
                  note: `${data.invoices.overdue} overdue`,
                  tone: data.invoices.overdue ? "text-due" : "",
                },
                { k: "Active projects", v: String(activeProjects), note: `${data.projects.completed} completed` },
                { k: "Clients", v: String(data.totalClients), note: "in your records" },
              ].map((s) => (
                <div key={s.k} className="bg-paper p-6">
                  <dt className="text-sm text-ink-soft">{s.k}</dt>
                  <dd className={`num mt-1 font-display text-3xl font-bold ${s.tone ?? ""}`}>{s.v}</dd>
                  <dd className="mt-1 text-sm text-ink-soft">{s.note}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-10 grid gap-10 lg:grid-cols-2">
              <section>
                <h2 className="font-display text-xl font-semibold">Recent invoices</h2>
                {data.recentInvoices.length === 0 ? (
                  <p className="mt-3 text-ink-soft">No invoices yet. Your first one will show up here.</p>
                ) : (
                  <ul className="mt-3 border-t-2 border-ink">
                    {data.recentInvoices.map((inv) => (
                      <li key={inv.id} className="flex items-center justify-between gap-3 border-b border-rule py-3">
                        <span>
                          <span className="num block font-medium">{inv.invoiceNumber}</span>
                          <span className="text-sm text-ink-soft">{inv.client?.fullName}</span>
                        </span>
                        <span className="flex items-center gap-3">
                          <span className="num">{money(inv.totalAmount)}</span>
                          <Status value={inv.status} />
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section>
                <h2 className="font-display text-xl font-semibold">Recent projects</h2>
                {data.recentProjects.length === 0 ? (
                  <p className="mt-3 text-ink-soft">No projects yet. Add a client, then start a project for them.</p>
                ) : (
                  <ul className="mt-3 border-t-2 border-ink">
                    {data.recentProjects.map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-3 border-b border-rule py-3">
                        <span>
                          <span className="block font-medium">{p.title}</span>
                          <span className="text-sm text-ink-soft">{p.client?.fullName}</span>
                        </span>
                        <Status value={p.status} />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </>
        )}
      </main>
    </>
  );
}
