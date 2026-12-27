"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import api from "@/lib/axios";
import { formatDate, formatMoney } from "@/lib/format";
import { statusLabel, statusPill } from "@/lib/status";
import { showApiError } from "@/lib/api-error";
import { PageHeader, PRIMARY_BUTTON } from "@/components/page-header";
import { Ledger, LedgerRow } from "@/components/ledger";

/**
 * The invoices ledger (roadmap 4.8, design/screens/Invoice.html).
 *
 * The third list built from the same header and list components as clients
 * and projects, so all three read as one app: counted status tabs, a 2px
 * ink rule, and the whole row a link to the invoice. Editing and deleting
 * live on the invoice's own page, as they do for the other two — the row has
 * nothing competing with the link, and no shouted column headings.
 */

interface Invoice {
  id: string;
  invoiceNumber: string;
  status: string;
  dueDate: string;
  totalAmount: number;
  currency: string;
  client: { id: string; fullName: string } | null;
  project: { id: string; title: string } | null;
}

type StatusCounts = Record<string, number>;

const TABS = ["all", "draft", "sent", "paid", "overdue"];

/** The tabs add "all" on top of the real statuses. */
const tabLabel = (s: string) => (s === "all" ? "All" : statusLabel(s));

/** Invoice / Project / Due / Amount / Status. */
const COLUMNS = "1.8fr 1.5fr 130px 1fr 110px";
/** Phones keep the number and client, the amount and the status pill. */
const MOBILE_COLUMNS = "1fr auto auto";

/**
 * True when the due date has gone by and the money has not arrived.
 *
 * The API flips sent invoices to overdue whenever the list is read, so the
 * status is normally enough; the date check covers a row that was fetched
 * before midnight and is still on screen after it.
 */
function isOverdue(invoice: Invoice): boolean {
  if (invoice.status === "overdue") return true;
  if (invoice.status !== "sent") return false;
  return String(invoice.dueDate).slice(0, 10) < new Date().toISOString().slice(0, 10);
}

export default function InvoicesPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [counts, setCounts] = useState<StatusCounts>({});
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);

  // Both arguments are always passed: reading `page` and `filter` through a
  // default would make this a new function on every render, which is exactly
  // what the mount-only effect below must not depend on.
  const load = useCallback(async (p: number, status: string) => {
    try {
      const params: Record<string, string | number> = { page: p, limit: 20 };
      if (status !== "all") params.status = status;
      const res = await api.get<{
        data: Invoice[];
        page: number;
        totalPages: number;
        statusCounts: StatusCounts;
      }>("/invoices", { params });
      setInvoices(res.data.data);
      setPage(res.data.page);
      setTotalPages(res.data.totalPages);
      setCounts(res.data.statusCounts ?? {});
    } catch (err) {
      showApiError(err, "Failed to load invoices");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(1, "all");
  }, [load]);

  function changeFilter(status: string) {
    setFilter(status);
    setPage(1);
    load(1, status);
  }

  return (
    <div className="space-y-6">
      {/* The count is how many invoices there are, not how many this tab
          holds — the tab says that itself, and a heading that changed with
          every tab would read as the list having shrunk. */}
      <PageHeader
        title="Invoices"
        count={counts.all ?? 0}
        actions={
          <Link href="/invoices/new" className={PRIMARY_BUTTON}>
            New invoice
          </Link>
        }
      />

      {/* Status tabs. Real buttons in a tablist, each carrying its count, so
          an empty tab says 0 rather than disappearing. */}
      <div role="tablist" aria-label="Filter by status" className="flex flex-wrap gap-1.5">
        {TABS.map((tab) => {
          const selected = filter === tab;
          return (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => changeFilter(tab)}
              className={`inline-flex h-10 items-center rounded-full border px-4 text-sm font-semibold ${
                selected
                  ? "border-ink bg-ink text-paper"
                  : "border-rule bg-paper text-ink hover:bg-ledger"
              }`}
            >
              {tabLabel(tab)}
              <span className="num ml-1.5 opacity-70">{counts[tab] ?? 0}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex h-48 items-center justify-center">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-ink border-t-transparent" />
        </div>
      ) : invoices.length === 0 ? (
        <div className="rounded-[14px] border border-rule bg-paper px-6 py-12 text-center">
          {filter === "all" ? (
            <>
              <h2 className="font-display text-xl font-semibold">No invoices yet.</h2>
              <p className="mt-2 text-ink-soft">
                Bill a client for a project, and what you are owed shows up here.
              </p>
              <Link href="/invoices/new" className={`mt-6 ${PRIMARY_BUTTON}`}>
                New invoice
              </Link>
            </>
          ) : (
            <>
              <h2 className="font-display text-xl font-semibold">
                No {tabLabel(filter).toLowerCase()} invoices
              </h2>
              <p className="mt-2 text-ink-soft">Nothing in this tab right now.</p>
              <button
                type="button"
                onClick={() => changeFilter("all")}
                className={`mt-6 ${PRIMARY_BUTTON}`}
              >
                Show all invoices
              </button>
            </>
          )}
        </div>
      ) : (
        <Ledger
          columns={COLUMNS}
          mobileColumns={MOBILE_COLUMNS}
          headings={[
            "Invoice",
            "Project",
            "Due",
            { label: "Amount", align: "right" },
            "Status",
          ]}
        >
          {invoices.map((inv) => {
            const late = isOverdue(inv);
            return (
              <LedgerRow key={inv.id} href={`/invoices/${inv.id}`}>
                <span className="min-w-0">
                  <span className="num block truncate text-base font-semibold">
                    {inv.invoiceNumber}
                  </span>
                  <span className="block truncate text-sm text-ink-soft">
                    {inv.client?.fullName ?? "—"}
                  </span>
                </span>
                {/* The project and the due date are what a phone drops. */}
                <span className="hidden min-w-0 truncate text-sm text-ink-soft md:block">
                  {inv.project?.title ?? "—"}
                </span>
                <span
                  className={`num hidden text-sm md:block ${late ? "text-due" : "text-ink-soft"}`}
                >
                  {formatDate(inv.dueDate)}
                  {late && <span className="sr-only"> — overdue</span>}
                </span>
                <span className="num text-right font-semibold whitespace-nowrap">
                  {formatMoney(inv.totalAmount, inv.currency)}
                </span>
                <span className="text-right md:text-left">
                  <span className={statusPill(inv.status)}>{statusLabel(inv.status)}</span>
                </span>
              </LedgerRow>
            );
          })}
        </Ledger>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-ink-soft">
            Page {page} of {totalPages}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => load(page - 1, filter)}
              disabled={page <= 1}
              className="h-11 rounded-[9px] border border-rule bg-paper px-4 text-sm font-semibold hover:bg-ledger disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => load(page + 1, filter)}
              disabled={page >= totalPages}
              className="h-11 rounded-[9px] border border-rule bg-paper px-4 text-sm font-semibold hover:bg-ledger disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
