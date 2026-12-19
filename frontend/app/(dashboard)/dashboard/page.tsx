"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import api from "@/lib/axios";
import { formatMoney } from "@/lib/format";
import { statusColors, statusLabel, statusPill } from "@/lib/status";
import { showApiError } from "@/lib/api-error";

interface DashboardData {
  totalClients: number;
  projects: Record<string, number>;
  invoices: Record<string, number>;
  totalRevenue: number;
  totalUnpaid: number;
  recentProjects: {
    id: string;
    title: string;
    status: string;
    client: { fullName: string } | null;
    budget: number | null;
  }[];
  recentInvoices: {
    id: string;
    invoiceNumber: string;
    status: string;
    totalAmount: number;
    dueDate: string;
    client: { fullName: string } | null;
  }[];
}


function StatCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <div className={`bg-paper rounded-xl border p-5 shadow-sm ${accent ? "border-ink/40" : "border-rule"}`}>
      <p className="text-xs font-medium text-ink-soft uppercase tracking-wide">{label}</p>
      <p className={`mt-2 text-2xl font-semibold ${accent ? "text-ink" : "text-ink"}`}>{value}</p>
      {sub && <p className="mt-1 text-xs text-ink-soft">{sub}</p>}
    </div>
  );
}

export default function DashboardPage() {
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
      <div className="flex items-center justify-center h-64">
        <div className="w-6 h-6 rounded-full border-2 border-ink border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!data) return null;

  const activeProjects =
    (data.projects.pending ?? 0) + (data.projects.in_progress ?? 0);
  const totalInvoices = Object.values(data.invoices).reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-8 max-w-5xl">
      {/* Header */}
      <div>
        <h1 className="text-xl font-semibold text-ink">Dashboard</h1>
        <p className="text-sm text-ink-soft mt-0.5">Here&apos;s what&apos;s happening with your work.</p>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Clients"
          value={String(data.totalClients)}
          sub="all time"
        />
        <StatCard
          label="Active Projects"
          value={String(activeProjects)}
          sub={`${data.projects.completed ?? 0} completed`}
        />
        <StatCard
          label="Revenue"
          value={formatMoney(data.totalRevenue)}
          sub="from paid invoices"
          accent
        />
        <StatCard
          label="Unpaid"
          value={formatMoney(data.totalUnpaid)}
          sub={`${(data.invoices.sent ?? 0) + (data.invoices.overdue ?? 0)} invoices`}
        />
      </div>

      {/* Project status breakdown */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {Object.entries(data.projects).map(([status, count]) => (
          <div key={status} className="bg-paper border border-rule rounded-lg px-4 py-3 flex items-center justify-between shadow-sm">
            <span className="text-sm text-ink-soft">{statusLabel(status)}</span>
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${statusColors(status)}`}>{count}</span>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Recent Projects */}
        <div className="bg-paper border border-rule rounded-xl shadow-sm">
          <div className="flex items-center justify-between px-5 py-4 border-b border-rule">
            <h2 className="text-sm font-semibold text-ink">Recent Projects</h2>
            <Link href="/projects" className="text-xs text-ink hover:underline">
              View all
            </Link>
          </div>
          <div className="divide-y divide-rule">
            {data.recentProjects.length === 0 && (
              <p className="px-5 py-6 text-sm text-ink-soft text-center">No projects yet</p>
            )}
            {data.recentProjects.map((p) => (
              <Link
                key={p.id}
                href={`/projects/${p.id}`}
                className="flex items-center justify-between px-5 py-3.5 hover:bg-ledger transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink truncate">{p.title}</p>
                  <p className="text-xs text-ink-soft truncate">{p.client?.fullName ?? "—"}</p>
                </div>
                <div className="flex items-center gap-3 ml-4 shrink-0">
                  {p.budget && (
                    <span className="text-xs text-ink-soft">{formatMoney(p.budget)}</span>
                  )}
                  <span className={statusPill(p.status)}>
                    {statusLabel(p.status)}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Recent Invoices */}
        <div className="bg-paper border border-rule rounded-xl shadow-sm">
          <div className="flex items-center justify-between px-5 py-4 border-b border-rule">
            <h2 className="text-sm font-semibold text-ink">Recent Invoices</h2>
            <Link href="/invoices" className="text-xs text-ink hover:underline">
              View all
            </Link>
          </div>
          <div className="divide-y divide-rule">
            {data.recentInvoices.length === 0 && (
              <p className="px-5 py-6 text-sm text-ink-soft text-center">No invoices yet</p>
            )}
            {data.recentInvoices.map((inv) => (
              <Link
                key={inv.id}
                href={`/invoices/${inv.id}`}
                className="flex items-center justify-between px-5 py-3.5 hover:bg-ledger transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">{inv.invoiceNumber}</p>
                  <p className="text-xs text-ink-soft truncate">{inv.client?.fullName ?? "—"}</p>
                </div>
                <div className="flex items-center gap-3 ml-4 shrink-0">
                  <span className="text-xs font-medium text-ink">{formatMoney(inv.totalAmount)}</span>
                  <span className={statusPill(inv.status)}>
                    {statusLabel(inv.status)}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </div>

      {/* Invoice status breakdown */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {Object.entries(data.invoices).map(([status, count]) => (
          <div key={status} className="bg-paper border border-rule rounded-lg px-4 py-3 flex items-center justify-between shadow-sm">
            <span className="text-sm text-ink-soft">{statusLabel(status)}</span>
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${statusColors(status)}`}>
              {count}/{totalInvoices}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
