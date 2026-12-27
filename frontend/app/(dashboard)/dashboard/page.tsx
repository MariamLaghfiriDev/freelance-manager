"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import api from "@/lib/axios";
import { useAuth } from "@/lib/auth-context";
import { formatMoney } from "@/lib/format";
import type { MoneyTotal } from "@/lib/currency";
import { MoneyTotals } from "@/components/money-totals";
import { statusLabel, statusPill } from "@/lib/status";
import { showApiError } from "@/lib/api-error";

type AttentionItem =
  | {
      kind: "invoice";
      id: string;
      invoiceNumber: string;
      client: string | null;
      amount: number;
      currency: string;
      daysOverdue: number;
    }
  | {
      kind: "project";
      id: string;
      title: string;
      client: string | null;
      endDate: string;
      daysLeft: number;
      openTasks: number;
    };

interface DashboardData {
  totalClients: number;
  projects: Record<string, number>;
  invoices: Record<string, number>;
  /** Paid, and sent + overdue: one amount per currency, never added (5.4). */
  revenue: MoneyTotal[];
  unpaid: MoneyTotal[];
  totalOpenTasks: number;
  attention: AttentionItem[];
  activeProjects: {
    id: string;
    title: string;
    client: string | null;
    doneTasks: number;
    totalTasks: number;
  }[];
  recentInvoices: {
    id: string;
    invoiceNumber: string;
    status: string;
    totalAmount: number;
    currency: string;
    dueDate: string;
    client: { fullName: string } | null;
  }[];
}

function greeting(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

const longDate = (d: Date) =>
  d.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

/** "5 days overdue", "ends tomorrow" — the urgency in words. */
function attentionText(item: AttentionItem) {
  if (item.kind === "invoice") {
    const days = item.daysOverdue;
    const late = days === 0 ? "is due today" : `is ${days} ${days === 1 ? "day" : "days"} overdue`;
    return {
      href: `/invoices/${item.id}`,
      title: `${item.invoiceNumber} ${late}`,
      detail: [item.client, formatMoney(item.amount, item.currency)].filter(Boolean).join(", "),
      action: "Open invoice",
      dot: "bg-due",
    };
  }
  const days = item.daysLeft;
  const when =
    days < 0
      ? `ended ${-days} ${days === -1 ? "day" : "days"} ago`
      : days === 0
        ? "ends today"
        : days === 1
          ? "ends tomorrow"
          : `ends in ${days} days`;
  return {
    href: `/projects/${item.id}`,
    title: `${item.title} ${when}`,
    detail: `${item.openTasks} ${item.openTasks === 1 ? "task" : "tasks"} still open`,
    action: "Open project",
    dot: days < 0 ? "bg-due" : "bg-mark",
  };
}

function Stat({
  label,
  value,
  note,
  tone = "text-ink",
}: {
  label: string;
  value: React.ReactNode;
  note: string;
  tone?: string;
}) {
  return (
    <div className="bg-paper px-6 py-5">
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className={`num mt-1.5 font-display text-[28px] font-bold leading-tight sm:text-[34px] ${tone}`}>
        {value}
      </dd>
      <dd className="mt-1 text-sm text-ink-soft">{note}</dd>
    </div>
  );
}

function SectionHeading({ title, href, label }: { title: string; href: string; label: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="font-display text-xl font-semibold">{title}</h2>
      <Link href={href} className="text-sm font-semibold hover:underline">
        {label}
      </Link>
    </div>
  );
}

export default function DashboardPage() {
  const { user, currency } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get<DashboardData>("/dashboard")
      .then((res) => setData(res.data))
      .catch((err) => showApiError(err, "Failed to load dashboard"))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-ink border-t-transparent" />
      </div>
    );
  }

  if (!data) return null;

  const now = new Date();
  const firstName = (user?.fullName ?? "").trim().split(/\s+/)[0];
  const activeCount = (data.projects.pending ?? 0) + (data.projects.in_progress ?? 0);
  const unpaidCount = (data.invoices.sent ?? 0) + (data.invoices.overdue ?? 0);
  const overdueCount = data.invoices.overdue ?? 0;
  const paidCount = data.invoices.paid ?? 0;
  const brandNew =
    data.totalClients === 0 &&
    activeCount === 0 &&
    data.recentInvoices.length === 0;

  return (
    <div className="space-y-7">
      {/* Greeting */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold tracking-[-0.02em] sm:text-4xl">
            {greeting(now.getHours())}
            {firstName ? `, ${firstName}` : ""}
          </h1>
          <p className="mt-1.5 text-ink-soft">{longDate(now)}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link
            href="/clients"
            className="inline-flex h-11 items-center rounded-[9px] border border-rule bg-paper px-4 text-[15px] font-semibold hover:bg-ledger"
          >
            Add client
          </Link>
          <Link
            href="/invoices/new"
            className="inline-flex h-11 items-center rounded-[9px] bg-ink px-4 text-[15px] font-semibold text-paper hover:bg-ink/90"
          >
            Create invoice
          </Link>
        </div>
      </div>

      {brandNew ? (
        <section className="rounded-[14px] border border-rule bg-paper px-6 py-12 text-center">
          <h2 className="font-display text-xl font-semibold">Start with your first client</h2>
          <p className="mx-auto mt-2 max-w-md text-ink-soft">
            Add a client, give them a project, and the tasks, expenses and invoices all hang off it.
          </p>
          <Link
            href="/clients"
            className="mt-6 inline-flex h-11 items-center rounded-[9px] bg-ink px-5 text-[15px] font-semibold text-paper hover:bg-ink/90"
          >
            Add your first client
          </Link>
        </section>
      ) : (
        <>
          {/* Needs attention */}
          <section
            aria-labelledby="needs-attention"
            className="rounded-[14px] border border-rule bg-paper px-6 py-5"
          >
            <h2 id="needs-attention" className="font-display text-[19px] font-semibold">
              Needs attention
            </h2>
            {data.attention.length === 0 ? (
              <p className="mt-3 text-ink-soft">Nothing needs your attention right now.</p>
            ) : (
              <div className="mt-3">
                {data.attention.map((item) => {
                  const row = attentionText(item);
                  return (
                    <Link
                      key={`${item.kind}-${item.id}`}
                      href={row.href}
                      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-ledger py-3 hover:bg-ledger/50"
                    >
                      <span className="flex items-start gap-3">
                        <span
                          className={`mt-2 h-2 w-2 shrink-0 rounded-full ${row.dot}`}
                          aria-hidden="true"
                        />
                        <span>
                          <span className="font-semibold">{row.title}</span>
                          <span className="text-ink-soft"> — {row.detail}</span>
                        </span>
                      </span>
                      <span className="whitespace-nowrap text-sm font-semibold">{row.action}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>

          {/* The four totals */}
          <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-[14px] border border-rule bg-rule sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label="Earned"
              value={<MoneyTotals totals={data.revenue} preferred={currency} />}
              note={`${paidCount} paid ${paidCount === 1 ? "invoice" : "invoices"}`}
            />
            <Stat
              label="Still owed"
              value={<MoneyTotals totals={data.unpaid} preferred={currency} />}
              note={
                overdueCount > 0
                  ? `${overdueCount} overdue`
                  : `${unpaidCount} unpaid ${unpaidCount === 1 ? "invoice" : "invoices"}`
              }
              tone={overdueCount > 0 ? "text-due" : "text-ink"}
            />
            <Stat
              label="Active projects"
              value={String(activeCount)}
              note={`${data.totalOpenTasks} open ${data.totalOpenTasks === 1 ? "task" : "tasks"}`}
            />
            <Stat
              label="Clients"
              value={String(data.totalClients)}
              note="in your records"
            />
          </dl>

          {/* The two ledgers */}
          <div className="grid gap-10 lg:grid-cols-2">
            <section aria-labelledby="recent-invoices">
              <SectionHeading title="Recent invoices" href="/invoices" label="All invoices" />
              <div className="mt-3 border-t-2 border-ink">
                {data.recentInvoices.length === 0 ? (
                  <p className="py-4 text-ink-soft">No invoices yet.</p>
                ) : (
                  data.recentInvoices.map((inv) => (
                    <Link
                      key={inv.id}
                      href={`/invoices/${inv.id}`}
                      className="flex items-center justify-between gap-3 border-b border-rule py-3.5 hover:bg-paper"
                    >
                      <span className="min-w-0">
                        <span className="num block font-semibold">{inv.invoiceNumber}</span>
                        <span className="block truncate text-sm text-ink-soft">
                          {inv.client?.fullName ?? "—"}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-3">
                        <span className="num">{formatMoney(inv.totalAmount, inv.currency)}</span>
                        <span className={statusPill(inv.status)}>{statusLabel(inv.status)}</span>
                      </span>
                    </Link>
                  ))
                )}
              </div>
            </section>

            <section aria-labelledby="active-projects">
              <SectionHeading title="Active projects" href="/projects" label="All projects" />
              <div className="mt-3 border-t-2 border-ink">
                {data.activeProjects.length === 0 ? (
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 py-4 text-ink-soft">
                    No projects on the go.
                    <Link href="/projects" className="font-semibold text-ink hover:underline">
                      New project
                    </Link>
                  </p>
                ) : (
                  data.activeProjects.map((p) => {
                    const pct =
                      p.totalTasks > 0 ? Math.round((p.doneTasks / p.totalTasks) * 100) : 0;
                    return (
                      <Link
                        key={p.id}
                        href={`/projects/${p.id}`}
                        className="block border-b border-rule py-3.5 hover:bg-paper"
                      >
                        <span className="flex justify-between gap-3">
                          <span className="truncate font-semibold">{p.title}</span>
                          <span className="num shrink-0 text-sm text-ink-soft">
                            {p.doneTasks} of {p.totalTasks} tasks
                          </span>
                        </span>
                        <span className="block truncate text-sm text-ink-soft">
                          {p.client ?? "—"}
                        </span>
                        <span
                          className="mt-2 block h-1.5 rounded-[3px] bg-ledger"
                          aria-hidden="true"
                        >
                          <span
                            className="block h-1.5 rounded-[3px] bg-ink"
                            style={{ width: `${pct}%` }}
                          />
                        </span>
                      </Link>
                    );
                  })
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
