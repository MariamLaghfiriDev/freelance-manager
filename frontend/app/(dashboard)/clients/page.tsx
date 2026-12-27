"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import api from "@/lib/axios";
import type { MoneyTotal } from "@/lib/currency";
import { MoneyTotals } from "@/components/money-totals";
import { useAuth } from "@/lib/auth-context";
import { showApiError } from "@/lib/api-error";
import { ClientPanel, type ClientFields } from "@/components/client-panel";
import { PageHeader, PRIMARY_BUTTON, SECONDARY_BUTTON } from "@/components/page-header";
import { Ledger, LedgerRow } from "@/components/ledger";

/**
 * The clients ledger (roadmap 4.4, design/screens/Clients.html).
 *
 * A row per client with what you actually need to see: who they are, how to
 * reach them, how many projects they have and what they still owe. The
 * whole row opens their page; Edit and Delete live there, so the list has no
 * buttons competing with the link.
 */

interface ClientRow extends ClientFields {
  projectCount: number;
  /** Sent + overdue, one amount per currency (roadmap 5.4). */
  owed: MoneyTotal[];
}

interface ClientList {
  data: ClientRow[];
  total: number;
  page: number;
  totalPages: number;
}

/** Wait this long after the last keystroke before asking the API. */
const SEARCH_DEBOUNCE_MS = 300;

/** Name and what is owed are the two columns a phone keeps. */
const COLUMNS = "2fr 2fr 90px 130px";

/** The four avatar tints from the design, rotated down the list. */
const TINTS = ["bg-paid-soft", "bg-mark", "bg-ledger", "bg-due-soft"];

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "?"
  );
}

export default function ClientsPage() {
  const { currency } = useAuth();
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  /** The term the rows on screen were fetched with, for the empty state. */
  const [searched, setSearched] = useState("");
  const [panelFor, setPanelFor] = useState<ClientFields | null | undefined>(
    undefined,
  );

  const load = useCallback(async (p: number, term: string) => {
    try {
      const params: Record<string, string | number> = { page: p, limit: 20 };
      if (term.trim()) params.search = term.trim();
      const res = await api.get<ClientList>("/clients", { params });
      setClients(res.data.data);
      setTotal(res.data.total);
      setPage(res.data.page);
      setTotalPages(res.data.totalPages);
      setSearched(term.trim());
    } catch (err) {
      showApiError(err, "Failed to load clients");
    } finally {
      setLoading(false);
    }
  }, []);

  // Search as you type, but only once typing pauses: one request per word,
  // not one per letter. The first run is the plain unfiltered list.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      load(1, "");
      return;
    }
    const timer = setTimeout(() => {
      setPage(1);
      load(1, search);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search, load]);

  const openAdd = () => setPanelFor(null);

  /** A saved client could fall outside the current page or search. Refetch. */
  const afterSave = () => {
    setPanelFor(undefined);
    load(page, searched);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clients"
        count={total}
        actions={
          <>
            <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-[9px] border border-rule bg-paper px-3.5 focus-within:border-ink sm:min-w-[290px]">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="shrink-0 text-ink-soft" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search clients"
                placeholder="Search by name or company"
                className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-soft"
              />
            </label>
            <button type="button" onClick={openAdd} className={PRIMARY_BUTTON}>
              Add client
            </button>
          </>
        }
      />

      {/* The ledger */}
      {loading ? (
        <div className="flex h-48 items-center justify-center">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-ink border-t-transparent" />
        </div>
      ) : clients.length === 0 ? (
        <div className="rounded-[14px] border border-rule bg-paper px-6 py-12 text-center">
          {searched ? (
            <>
              <h2 className="font-display text-xl font-semibold">
                No clients match “{searched}”
              </h2>
              <p className="mt-2 text-ink-soft">
                Try part of a name, company or email address.
              </p>
              <button
                type="button"
                onClick={() => setSearch("")}
                className={`mt-6 ${SECONDARY_BUTTON}`}
              >
                Clear search
              </button>
            </>
          ) : (
            <>
              <h2 className="font-display text-xl font-semibold">
                No clients yet
              </h2>
              <p className="mt-2 text-ink-soft">
                Add your first client, then give them a project.
              </p>
              <button
                type="button"
                onClick={openAdd}
                className={`mt-6 ${PRIMARY_BUTTON}`}
              >
                Add your first client
              </button>
            </>
          )}
        </div>
      ) : (
        <Ledger
          columns={COLUMNS}
          headings={[
            "Client",
            "Contact",
            { label: "Projects", align: "right" },
            { label: "Still owed", align: "right" },
          ]}
        >
          {clients.map((client, i) => (
            <LedgerRow key={client.id} href={`/clients/${client.id}`}>
              <span className="flex min-w-0 items-center gap-3">
                <span
                  className={`grid h-[38px] w-[38px] flex-none place-items-center rounded-[10px] font-display text-sm font-bold ${TINTS[i % TINTS.length]}`}
                  aria-hidden="true"
                >
                  {initials(client.fullName)}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">
                    {client.fullName}
                  </span>
                  <span className="block truncate text-sm text-ink-soft">
                    {client.company ?? "—"}
                  </span>
                </span>
              </span>
              {/* Contact and the project count are the first things to go on a
                  phone: the name and what is owed are what the row is for. */}
              <span className="hidden min-w-0 text-sm text-ink-soft md:block">
                <span className="block truncate">{client.email ?? "—"}</span>
                <span className="num block truncate">{client.phone ?? "—"}</span>
              </span>
              {/* The column headings are decoration for a list of links, so
                  each number says what it is for anyone not seeing them. */}
              <span className="num hidden text-right md:block">
                {client.projectCount}
                <span className="sr-only">
                  {client.projectCount === 1 ? " project" : " projects"}
                </span>
              </span>
              <span
                className={`num text-right font-semibold ${client.owed.length > 0 ? "text-due" : "text-ink-soft"}`}
              >
                {client.owed.length > 0 ? (
                  <>
                    <MoneyTotals totals={client.owed} preferred={currency} />
                    <span className="sr-only"> still owed</span>
                  </>
                ) : (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">nothing owed</span>
                  </>
                )}
              </span>
            </LedgerRow>
          ))}
        </Ledger>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-ink-soft">
            Page {page} of {totalPages}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => load(page - 1, searched)}
              disabled={page <= 1}
              className="h-11 rounded-[9px] border border-rule bg-paper px-4 text-sm font-semibold hover:bg-ledger disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => load(page + 1, searched)}
              disabled={page >= totalPages}
              className="h-11 rounded-[9px] border border-rule bg-paper px-4 text-sm font-semibold hover:bg-ledger disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {panelFor !== undefined && (
        <ClientPanel
          client={panelFor}
          onClose={() => setPanelFor(undefined)}
          onSaved={afterSave}
        />
      )}
    </div>
  );
}
