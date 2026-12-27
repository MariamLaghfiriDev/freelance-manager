"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import api from "@/lib/axios";
import { formatDate, formatMoney } from "@/lib/format";
import { statusLabel, statusPill } from "@/lib/status";
import { showApiError } from "@/lib/api-error";
import { ProjectPanel } from "@/components/project-panel";
import { PageHeader, PRIMARY_BUTTON } from "@/components/page-header";
import { Ledger, LedgerRow } from "@/components/ledger";

/**
 * The projects ledger (roadmap 4.5, design/screens/Projects.html).
 *
 * Built from the same header and list components as the clients page, so the
 * two read as one app. What a project adds over a client is progress: the
 * status tabs carry their counts, each row shows how far its tasks have got,
 * and a deadline that has passed is in the due colour.
 *
 * Editing and deleting live on the project's own page, as they do for
 * clients — a row is a link and nothing else.
 */

interface Client {
  id: string;
  fullName: string;
}

interface Project {
  id: string;
  title: string;
  description: string | null;
  status: string;
  startDate: string | null;
  endDate: string | null;
  budget: number | null;
  currency: string;
  clientId: string;
  client: Client | null;
  doneTasks: number;
  totalTasks: number;
}

type StatusCounts = Record<string, number>;

const TABS = ["all", "pending", "in_progress", "completed", "cancelled"];

/** The tabs add "all" on top of the real statuses. */
const tabLabel = (s: string) => (s === "all" ? "All" : statusLabel(s));

/** Statuses where a date in the past is not news. */
const FINISHED = new Set(["completed", "cancelled"]);

/** Project / Status / Dates / Tasks / Budget. */
const COLUMNS = "2.2fr 120px 170px 1.2fr 120px";

/** "10 Nov 2026 – 5 Dec 2026", or whichever end of it the project has. */
function dateRange(start: string | null, end: string | null): string {
  if (start && end) return `${formatDate(start)} – ${formatDate(end)}`;
  if (start) return `From ${formatDate(start)}`;
  if (end) return `Until ${formatDate(end)}`;
  return "No dates";
}

/** True when the end date has gone by and the project is still running. */
function isLate(project: Project): boolean {
  if (!project.endDate || FINISHED.has(project.status)) return false;
  const today = new Date().toISOString().slice(0, 10);
  return String(project.endDate).slice(0, 10) < today;
}

/**
 * `/projects?client=<id>` opens the form with that client chosen, which is
 * what "New project" on a client's page links to (roadmap 4.4). Reading the
 * query string needs a Suspense boundary around the hook, so the page proper
 * is one component down.
 */
export default function ProjectsPage() {
  return (
    <Suspense fallback={null}>
      <ProjectsList />
    </Suspense>
  );
}

function ProjectsList() {
  const preselectedClient = useSearchParams().get("client");
  const [projects, setProjects] = useState<Project[]>([]);
  const [counts, setCounts] = useState<StatusCounts>({});
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  /** undefined: closed. null: creating. A project: editing it. */
  const [panelFor, setPanelFor] = useState<Project | null | undefined>(undefined);

  const load = useCallback(async (p: number, status: string) => {
    try {
      const params: Record<string, string | number> = { page: p, limit: 20 };
      if (status !== "all") params.status = status;
      const res = await api.get<{
        data: Project[];
        page: number;
        totalPages: number;
        statusCounts: StatusCounts;
      }>("/projects", { params });
      setProjects(res.data.data);
      setPage(res.data.page);
      setTotalPages(res.data.totalPages);
      setCounts(res.data.statusCounts ?? {});
    } catch (err) {
      showApiError(err, "Failed to load projects");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(1, "all");
  }, [load]);

  // Arriving from a client's page: open the form on that client. Runs once —
  // the id comes from the URL the page was opened with.
  const handled = useRef(false);
  useEffect(() => {
    if (!preselectedClient || handled.current) return;
    handled.current = true;
    setPanelFor(null);
  }, [preselectedClient]);

  function changeFilter(status: string) {
    setFilter(status);
    setPage(1);
    load(1, status);
  }

  const openAdd = () => setPanelFor(null);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Projects"
        actions={
          <button type="button" onClick={openAdd} className={PRIMARY_BUTTON}>
            New project
          </button>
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
      ) : projects.length === 0 ? (
        <div className="rounded-[14px] border border-rule bg-paper px-6 py-12 text-center">
          {filter === "all" ? (
            <>
              <h2 className="font-display text-xl font-semibold">No projects yet.</h2>
              <p className="mt-2 text-ink-soft">
                Give a client a project, and its tasks, expenses and invoices hang off it.
              </p>
              <button type="button" onClick={openAdd} className={`mt-6 ${PRIMARY_BUTTON}`}>
                New project
              </button>
            </>
          ) : (
            <>
              <h2 className="font-display text-xl font-semibold">
                No {tabLabel(filter).toLowerCase()} projects
              </h2>
              <p className="mt-2 text-ink-soft">Nothing in this tab right now.</p>
              <button
                type="button"
                onClick={() => changeFilter("all")}
                className={`mt-6 ${PRIMARY_BUTTON}`}
              >
                Show all projects
              </button>
            </>
          )}
        </div>
      ) : (
        <Ledger
          columns={COLUMNS}
          headings={[
            "Project",
            "Status",
            "Dates",
            "Tasks",
            { label: "Budget", align: "right" },
          ]}
        >
          {projects.map((p) => {
            const pct =
              p.totalTasks > 0 ? Math.round((p.doneTasks / p.totalTasks) * 100) : 0;
            const late = isLate(p);
            return (
              <LedgerRow key={p.id} href={`/projects/${p.id}`}>
                <span className="min-w-0">
                  <span className="block truncate text-base font-semibold">{p.title}</span>
                  <span className="block truncate text-sm text-ink-soft">
                    {p.client?.fullName ?? "—"}
                  </span>
                </span>
                <span>
                  <span className={statusPill(p.status)}>{statusLabel(p.status)}</span>
                </span>
                {/* Dates and budget are what a phone drops; the progress bar
                    stays, on a row of its own underneath. */}
                <span
                  className={`num hidden text-sm md:block ${late ? "text-due" : "text-ink-soft"}`}
                >
                  {dateRange(p.startDate, p.endDate)}
                  {late && <span className="sr-only"> — overdue</span>}
                </span>
                <span className="col-span-2 flex items-center gap-2.5 md:col-span-1">
                  {/* `rule`, not `ledger`: the design's track is the same
                      colour as the page, so an empty bar vanished entirely
                      — the same trap the neutral status pill fell into. */}
                  <span className="h-1.5 flex-1 rounded-[3px] bg-rule" aria-hidden="true">
                    <span
                      className={`block h-1.5 rounded-[3px] ${p.status === "completed" ? "bg-paid" : "bg-ink"}`}
                      style={{ width: `${pct}%` }}
                    />
                  </span>
                  <span className="num whitespace-nowrap text-[13px] text-ink-soft">
                    {p.doneTasks} of {p.totalTasks}
                    <span className="sr-only"> tasks done</span>
                  </span>
                </span>
                <span className="num hidden text-right md:block">
                  {p.budget ? formatMoney(p.budget, p.currency) : "—"}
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

      {panelFor !== undefined && (
        <ProjectPanel
          project={panelFor}
          defaultClientId={preselectedClient}
          onClose={() => setPanelFor(undefined)}
          onSaved={() => {
            setPanelFor(undefined);
            load(page, filter);
          }}
        />
      )}
    </div>
  );
}
