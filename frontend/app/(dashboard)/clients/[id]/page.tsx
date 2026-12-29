"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import api from "@/lib/axios";
import { formatDate, formatMoney } from "@/lib/format";
import { sumByCurrency } from "@/lib/currency";
import { useAuth } from "@/lib/auth-context";
import { MoneyTotals } from "@/components/money-totals";
import { statusLabel, statusPill } from "@/lib/status";
import { isNotFound, showApiError } from "@/lib/api-error";
import { NotFoundPanel } from "@/components/not-found-panel";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ClientPanel, type ClientFields } from "@/components/client-panel";

/**
 * One client: how to reach them, their projects and their invoices
 * (roadmap 4.4).
 *
 * This is where the list's rows lead, and where Edit and Delete live — the
 * list itself is a ledger of links, with nothing to mis-click.
 *
 * Both lists are asked for by `clientId` (roadmap 4.5). They used to fetch a
 * page of everything and filter in the browser, which quietly lost rows past
 * the hundredth and sent data the page never showed.
 */

interface Project {
  id: string;
  title: string;
  status: string;
  startDate: string | null;
  endDate: string | null;
  budget: number | null;
  currency: string;
}

interface Invoice {
  id: string;
  invoiceNumber: string;
  status: string;
  totalAmount: number;
  currency: string;
  dueDate: string;
}



function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="mt-0.5 break-words">{value?.trim() ? value : "—"}</dd>
    </div>
  );
}

export default function ClientDetailPage({ params }: PageProps<"/clients/[id]">) {
  const { currency } = useAuth();
  const router = useRouter();
  const [id, setId] = useState<string | null>(null);
  const [client, setClient] = useState<ClientFields | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    params.then(({ id }) => setId(id));
  }, [params]);

  useEffect(() => {
    if (!id) return;
    const forClient = { params: { clientId: id, limit: 100 } };
    Promise.all([
      api.get<ClientFields>(`/clients/${id}`),
      api.get<{ data: Project[] }>("/projects", forClient),
      api.get<{ data: Invoice[] }>("/invoices", forClient),
    ])
      .then(([c, p, i]) => {
        setClient(c.data);
        setProjects(p.data.data);
        setInvoices(i.data.data);
      })
      .catch((err) => {
        // A deleted client is an answer, not an error to toast (3.11).
        if (isNotFound(err)) setMissing(true);
        else showApiError(err, "Failed to load client");
      })
      .finally(() => setLoading(false));
  }, [id]);

  async function handleDelete() {
    if (!client) return;
    setDeleting(true);
    try {
      await api.delete(`/clients/${client.id}`);
      toast.success("Client deleted");
      router.push("/clients");
    } catch (err) {
      showApiError(err, "Failed to delete client");
      setDeleting(false);
    }
  }

  if (missing) {
    return (
      <NotFoundPanel item="client" backHref="/clients" backLabel="Back to clients" />
    );
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-ink border-t-transparent" />
      </div>
    );
  }

  if (!client) return null;

  // Per currency, never added across them (roadmap 5.4).
  const totalsOf = (keep: (status: string) => boolean) =>
    sumByCurrency(
      invoices
        .filter((i) => keep(i.status))
        .map((i) => ({ amount: i.totalAmount, currency: i.currency })),
    );
  const paid = totalsOf((s) => s === "paid");
  const paidCount = invoices.filter((i) => i.status === "paid").length;
  const owed = totalsOf((s) => s === "sent" || s === "overdue");

  return (
    <div className="space-y-7">
      <div>
        <Link href="/clients" className="text-sm font-semibold text-ink-soft hover:text-ink">
          ← Clients
        </Link>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-[28px] font-bold tracking-[-0.02em] sm:text-4xl">
              {client.fullName}
            </h1>
            {client.company && (
              <p className="mt-1.5 text-ink-soft">{client.company}</p>
            )}
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="inline-flex h-11 items-center rounded-[9px] border border-rule bg-paper px-4 text-[15px] font-semibold hover:bg-ledger"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex h-11 items-center rounded-[9px] border border-rule bg-paper px-4 text-[15px] font-semibold text-due hover:bg-due-soft"
            >
              Delete
            </button>
          </div>
        </div>
      </div>

      {/* Contact */}
      <section
        aria-labelledby="contact"
        className="rounded-[14px] border border-rule bg-paper px-6 py-5"
      >
        <h2 id="contact" className="font-display text-[19px] font-semibold">
          Contact
        </h2>
        <dl className="mt-4 grid gap-5 sm:grid-cols-2">
          <Detail label="Email" value={client.email} />
          <Detail label="Phone" value={client.phone} />
          <Detail label="Company" value={client.company} />
          <Detail label="Address" value={client.address} />
        </dl>
        {client.notes?.trim() && (
          <div className="mt-5 border-t border-ledger pt-4">
            <h3 className="text-sm text-ink-soft">Notes</h3>
            <p className="mt-0.5 whitespace-pre-line">{client.notes}</p>
          </div>
        )}
      </section>

      {/* Projects */}
      <section aria-labelledby="projects">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="projects" className="font-display text-[19px] font-semibold">
            Projects{" "}
            <span className="num font-medium text-ink-soft">{projects.length}</span>
          </h2>
          {/* Opens the project form with this client already chosen. */}
          <Link
            href={`/projects?client=${client.id}`}
            className="inline-flex h-11 items-center rounded-[9px] bg-ink px-4 text-[15px] font-semibold text-paper hover:bg-ink/90"
          >
            New project
          </Link>
        </div>
        <div className="mt-3 border-t-2 border-ink">
          {projects.length === 0 ? (
            <p className="py-4 text-ink-soft">No projects for this client yet.</p>
          ) : (
            projects.map((p) => (
              <Link
                key={p.id}
                href={`/projects/${p.id}`}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-rule py-3.5 hover:bg-paper"
              >
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{p.title}</span>
                  <span className="num block text-sm text-ink-soft">
                    {p.endDate ? `Ends ${formatDate(p.endDate)}` : "No end date"}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-3">
                  <span className="num text-sm text-ink-soft">
                    {p.budget ? formatMoney(p.budget, p.currency) : "No budget"}
                  </span>
                  <span className={statusPill(p.status)}>{statusLabel(p.status)}</span>
                </span>
              </Link>
            ))
          )}
        </div>
      </section>

      {/* Invoices */}
      <section aria-labelledby="invoices">
        <h2 id="invoices" className="font-display text-[19px] font-semibold">
          Invoices{" "}
          <span className="num font-medium text-ink-soft">{invoices.length}</span>
        </h2>
        <dl className="mt-3 grid grid-cols-1 gap-px overflow-hidden rounded-[14px] border border-rule bg-rule sm:grid-cols-2">
          <div className="bg-paper px-6 py-5">
            <dt className="text-sm text-ink-soft">Paid</dt>
            <dd className="num mt-1.5 font-display text-[28px] font-bold leading-tight">
              <MoneyTotals totals={paid} preferred={currency} />
            </dd>
          </div>
          <div className="bg-paper px-6 py-5">
            <dt className="text-sm text-ink-soft">Still owed</dt>
            <dd
              className={`num mt-1.5 font-display text-[28px] font-bold leading-tight ${owed.length > 0 ? "text-due" : ""}`}
            >
              <MoneyTotals totals={owed} preferred={currency} />
            </dd>
          </div>
        </dl>
        <div className="mt-4 border-t-2 border-ink">
          {invoices.length === 0 ? (
            <p className="py-4 text-ink-soft">No invoices for this client yet.</p>
          ) : (
            invoices.map((inv) => (
              <Link
                key={inv.id}
                href={`/invoices/${inv.id}`}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-rule py-3.5 hover:bg-paper"
              >
                <span className="min-w-0">
                  <span className="num block font-semibold">{inv.invoiceNumber}</span>
                  <span className="num block text-sm text-ink-soft">
                    Due {formatDate(inv.dueDate)}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-3">
                  <span className="num">{formatMoney(inv.totalAmount, inv.currency)}</span>
                  <span className={statusPill(inv.status)}>
                    {statusLabel(inv.status)}
                  </span>
                </span>
              </Link>
            ))
          )}
        </div>
      </section>

      {editing && (
        <ClientPanel
          client={client}
          onClose={() => setEditing(false)}
          onSaved={(saved) => {
            setClient(saved);
            setEditing(false);
          }}
        />
      )}

      {/* Deleting a client deletes its invoices, so one with paid invoices
          can't go (5.5): the dialog says so instead of offering Delete. The
          API refuses too, whatever this page knows. */}
      {confirmDelete && paidCount > 0 && (
        <ConfirmDialog
          title="This client can't be deleted"
          message={`${client.fullName} has ${paidCount === 1 ? "1 paid invoice" : `${paidCount} paid invoices`}, and paid invoices can't be deleted. Mark ${paidCount === 1 ? "it" : "them"} as unpaid first if this client really has to go.`}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
      {confirmDelete && paidCount === 0 && (
        <ConfirmDialog
          title="Delete client"
          message={`Delete ${client.fullName}? Their projects, tasks, expenses and invoices will be deleted too. This can't be undone.`}
          busy={deleting}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={handleDelete}
        />
      )}
    </div>
  );
}
