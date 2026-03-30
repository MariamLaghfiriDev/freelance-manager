"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import api from "@/lib/axios";
import toast from "react-hot-toast";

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

const STATUS_COLORS: Record<string, string> = {
  pending: "bg-yellow-100 text-yellow-700",
  in_progress: "bg-blue-100 text-blue-700",
  completed: "bg-green-100 text-green-700",
  cancelled: "bg-gray-100 text-gray-500",
  draft: "bg-gray-100 text-gray-500",
  sent: "bg-blue-100 text-blue-700",
  paid: "bg-green-100 text-green-700",
  overdue: "bg-red-100 text-red-600",
};

const STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  in_progress: "In Progress",
  completed: "Completed",
  cancelled: "Cancelled",
  draft: "Draft",
  sent: "Sent",
  paid: "Paid",
  overdue: "Overdue",
};

function fmt(amount: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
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
    <div className={`bg-white rounded-xl border p-5 shadow-sm ${accent ? "border-[#c8a97e]/40" : "border-gray-100"}`}>
      <p className="text-xs font-medium text-gray-400 uppercase tracking-wide">{label}</p>
      <p className={`mt-2 text-2xl font-semibold ${accent ? "text-[#c8a97e]" : "text-gray-900"}`}>{value}</p>
      {sub && <p className="mt-1 text-xs text-gray-400">{sub}</p>}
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
      .catch(() => toast.error("Failed to load dashboard"))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-6 h-6 rounded-full border-2 border-[#c8a97e] border-t-transparent animate-spin" />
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
        <h1 className="text-xl font-semibold text-gray-900">Dashboard</h1>
        <p className="text-sm text-gray-400 mt-0.5">Here&apos;s what&apos;s happening with your work.</p>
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
          value={fmt(data.totalRevenue)}
          sub="from paid invoices"
          accent
        />
        <StatCard
          label="Unpaid"
          value={fmt(data.totalUnpaid)}
          sub={`${(data.invoices.sent ?? 0) + (data.invoices.overdue ?? 0)} invoices`}
        />
      </div>

      {/* Project status breakdown */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {Object.entries(data.projects).map(([status, count]) => (
          <div key={status} className="bg-white border border-gray-100 rounded-lg px-4 py-3 flex items-center justify-between shadow-sm">
            <span className="text-sm text-gray-500">{STATUS_LABELS[status]}</span>
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${STATUS_COLORS[status]}`}>{count}</span>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Recent Projects */}
        <div className="bg-white border border-gray-100 rounded-xl shadow-sm">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
            <h2 className="text-sm font-semibold text-gray-900">Recent Projects</h2>
            <Link href="/projects" className="text-xs text-[#c8a97e] hover:underline">
              View all
            </Link>
          </div>
          <div className="divide-y divide-gray-50">
            {data.recentProjects.length === 0 && (
              <p className="px-5 py-6 text-sm text-gray-400 text-center">No projects yet</p>
            )}
            {data.recentProjects.map((p) => (
              <Link
                key={p.id}
                href={`/projects/${p.id}`}
                className="flex items-center justify-between px-5 py-3.5 hover:bg-gray-50 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{p.title}</p>
                  <p className="text-xs text-gray-400 truncate">{p.client?.fullName ?? "—"}</p>
                </div>
                <div className="flex items-center gap-3 ml-4 shrink-0">
                  {p.budget && (
                    <span className="text-xs text-gray-500">{fmt(p.budget)}</span>
                  )}
                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_COLORS[p.status]}`}>
                    {STATUS_LABELS[p.status]}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Recent Invoices */}
        <div className="bg-white border border-gray-100 rounded-xl shadow-sm">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
            <h2 className="text-sm font-semibold text-gray-900">Recent Invoices</h2>
            <Link href="/invoices" className="text-xs text-[#c8a97e] hover:underline">
              View all
            </Link>
          </div>
          <div className="divide-y divide-gray-50">
            {data.recentInvoices.length === 0 && (
              <p className="px-5 py-6 text-sm text-gray-400 text-center">No invoices yet</p>
            )}
            {data.recentInvoices.map((inv) => (
              <Link
                key={inv.id}
                href={`/invoices/${inv.id}`}
                className="flex items-center justify-between px-5 py-3.5 hover:bg-gray-50 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900">{inv.invoiceNumber}</p>
                  <p className="text-xs text-gray-400 truncate">{inv.client?.fullName ?? "—"}</p>
                </div>
                <div className="flex items-center gap-3 ml-4 shrink-0">
                  <span className="text-xs font-medium text-gray-700">{fmt(inv.totalAmount)}</span>
                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_COLORS[inv.status]}`}>
                    {STATUS_LABELS[inv.status]}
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
          <div key={status} className="bg-white border border-gray-100 rounded-lg px-4 py-3 flex items-center justify-between shadow-sm">
            <span className="text-sm text-gray-500">{STATUS_LABELS[status]}</span>
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${STATUS_COLORS[status]}`}>
              {count}/{totalInvoices}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
