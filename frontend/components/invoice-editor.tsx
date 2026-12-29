"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import api from "@/lib/axios";
import { formatDate, formatMoney, lineAmount } from "@/lib/format";
import { CURRENCIES, currencyLabel } from "@/lib/currency";
import { useAuth } from "@/lib/auth-context";
import { statusLabel } from "@/lib/status";
import { stripEmpty, toPatch } from "@/lib/payload";
import { showApiError } from "@/lib/api-error";
import { Field, SelectField, TextareaField } from "@/components/form-fields";
import { PageHeader, PRIMARY_BUTTON, SECONDARY_BUTTON } from "@/components/page-header";
import { useUnsavedChanges } from "@/components/unsaved-changes";

/**
 * The invoice editor, as a page (roadmap 4.7, design/screens/InvoiceEditor.html).
 *
 * It used to be a modal over the invoices list, which meant the line items,
 * the suggestions and the running total all had to fit in a 672px box over a
 * page you could still see behind it. `/invoices/new` and
 * `/invoices/[id]/edit` both render this component: the fields and the
 * saving are identical, only the request and the buttons differ.
 *
 * The fields are the ones the API has today. Fractional quantities, tax and
 * locking a paid invoice are roadmap Phase 5 and deliberately absent; there
 * is no issue-date column either, so the issue date is shown (the invoice's
 * createdAt, or today for one that doesn't exist yet) rather than asked for.
 */

export interface EditorInvoice {
  id: string;
  invoiceNumber: string;
  status: string;
  dueDate: string;
  notes: string | null;
  createdAt: string;
  clientId: string;
  projectId: string | null;
  currency: string;
  items: { description: string; quantity: number; unitPrice: number }[];
}

interface Client {
  id: string;
  fullName: string;
}
interface Project {
  id: string;
  title: string;
  currency: string;
}
interface Task {
  id: string;
  title: string;
}
interface Expense {
  id: string;
  description: string;
  amount: number;
}

/**
 * A line while it is being typed. Both numbers are held as text and parsed
 * on save (roadmap 4.4b): a money box starts empty rather than at 0, and
 * clearing the quantity to retype it must not read as 0 for a keystroke.
 * `key` is React's, not the server's — a new line has no id yet, and an
 * index would move under the rows below a removed one.
 */
interface Line {
  key: string;
  description: string;
  quantity: string;
  unitPrice: string;
}

interface LineError {
  description?: string;
  quantity?: string;
  unitPrice?: string;
}

/** A done task or an expense offered as a line (roadmap 4.7 item 4). */
interface Suggestion {
  /** Unique across both kinds, and what "already added" is remembered by. */
  key: string;
  kind: "task" | "expense";
  label: string;
  description: string;
  unitPrice: string;
}

/** Emptying one of these in the edit form clears it on the server (3.12). */
const CLEARABLE = ["notes", "projectId"] as const;

/**
 * Status is a field only once there is an invoice to have one.
 *
 * On a new invoice the two buttons under the form *are* the status — "Save
 * draft" and "Save and mark as sent" — so a select beside them would be a
 * second control for the same value, and one of the two would have to lose.
 * Editing has one Save, so there the status is a field like any other.
 */
const EDIT_STATUSES = ["draft", "sent", "paid", "overdue"];

const DAYS_UNTIL_DUE = 30;

/** `YYYY-MM-DD` for a date input, in the viewer's own calendar days. */
function isoDay(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

const toNumber = (text: string): number => {
  const n = Number(text.trim().replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

/** The unit price as the API will store it: 2 decimals, 0 while blank. */
const priceOf = (line: Line) => Math.round(toNumber(line.unitPrice) * 100) / 100;
/** The quantity as the API will store it: 2 decimals (1.5 hours), 0 while blank. */
const quantityOf = (line: Line) => Math.round(toNumber(line.quantity) * 100) / 100;

/**
 * One line's money, rounded the way the API rounds it (`lineAmount` per
 * item, then the sum), so the total on screen is the total that comes back
 * from the save.
 */
const lineTotal = (line: Line) => lineAmount(quantityOf(line), priceOf(line));

/**
 * The keys are numbered per editor, from a counter that only ever moves in
 * an event handler. A module-level counter looked simpler and was a real
 * bug: the server renders this page too, its module is shared between
 * requests, and the keys it handed out were one ahead of the browser's — so
 * every line's input id mismatched on hydration.
 */
const blankLine = (key: number): Line => ({
  key: `line-${key}`,
  description: "",
  quantity: "1",
  unitPrice: "",
});

export function InvoiceEditor({
  invoice,
  presetClientId = "",
  presetProjectId = "",
}: {
  /** The invoice being edited, or nothing for a new one. */
  invoice?: EditorInvoice | null;
  /** `/invoices/new?clientId=…&projectId=…` from a project (roadmap 4.6). */
  presetClientId?: string;
  presetProjectId?: string;
}) {
  const router = useRouter();
  const editing = Boolean(invoice);
  const baseId = useId();

  const [form, setForm] = useState(() => ({
    clientId: invoice?.clientId ?? presetClientId,
    projectId: invoice?.projectId ?? presetProjectId,
    dueDate:
      invoice?.dueDate.slice(0, 10) ??
      isoDay(new Date(Date.now() + DAYS_UNTIL_DUE * 86400000)),
    status: invoice?.status ?? "draft",
    notes: invoice?.notes ?? "",
    // "" on a new invoice means "not chosen": it follows the project, or
    // else the account's setting, until someone picks one (roadmap 5.4).
    currency: invoice?.currency ?? "",
  }));

  const [lines, setLines] = useState<Line[]>(() =>
    invoice && invoice.items.length > 0
      ? invoice.items.map((item, i) => ({
          key: `line-${i}`,
          description: item.description,
          quantity: String(item.quantity),
          unitPrice: String(item.unitPrice),
        }))
      : [blankLine(0)],
  );
  const keyCounter = useRef(lines.length);
  /** A line nobody has seen yet, with a key no other line has. */
  const freshLine = (fields: Partial<Line> = {}): Line => ({
    ...blankLine((keyCounter.current += 1)),
    ...fields,
  });

  const [clients, setClients] = useState<Client[]>([]);
  /**
   * The fetched lists remember which client and which project they are for,
   * and the lists the form reads are derived from that. Clearing them when
   * the selection changes would mean writing state from an effect, and the
   * derived version has the better behaviour anyway: the previous client's
   * projects are gone the moment the client changes, not one render later.
   */
  const [clientProjects, setClientProjects] = useState<{ clientId: string; list: Project[] }>(
    { clientId: "", list: [] },
  );
  const [projectWork, setProjectWork] = useState<{
    projectId: string;
    tasks: Task[];
    expenses: Expense[];
  }>({ projectId: "", tasks: [], expenses: [] });
  const [added, setAdded] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ clientId?: string; dueDate?: string }>({});
  const [lineErrors, setLineErrors] = useState<Record<string, LineError>>({});
  const [linesProblem, setLinesProblem] = useState("");
  /** The description box to put the cursor in once its row has rendered. */
  const focusLine = useRef<string | null>(null);

  const projects = clientProjects.clientId === form.clientId ? clientProjects.list : [];

  const { currency: accountCurrency } = useAuth();
  const selectedProject = projects.find((p) => p.id === form.projectId);
  /** What the invoice is in: chosen, else its project's, else the account's. */
  const currency = form.currency || selectedProject?.currency || accountCurrency;
  // A sent invoice is a bill someone has; its currency is part of it.
  const currencyLocked = editing && invoice?.status !== "draft";
  const money = (amount: number) => formatMoney(amount, currency);
  /** A project's expenses are in the project's currency. */
  const projectCurrency = selectedProject?.currency ?? currency;

  /**
   * Unsaved changes, measured against the form as it opened. Comparing the
   * state itself rather than tracking "has typed" means typing a character
   * and deleting it again is not a change to warn about.
   */
  const [opened] = useState(() =>
    JSON.stringify({ form, lines: lines.map(stripKey) }),
  );
  const [saved, setSaved] = useState(false);
  const dirty =
    !saved && JSON.stringify({ form, lines: lines.map(stripKey) }) !== opened;
  const { dialog: leaveDialog, leave } = useUnsavedChanges(dirty);

  useEffect(() => {
    api
      .get<{ data: Client[] }>("/clients", { params: { limit: 100 } })
      .then((res) => setClients(res.data.data))
      .catch((err) => showApiError(err, "Failed to load clients"));
  }, []);

  // Only the chosen client's projects are offered: an invoice whose project
  // belongs to somebody else is a 400 from the API, so it should never be
  // selectable in the first place.
  useEffect(() => {
    const clientId = form.clientId;
    if (!clientId) return;
    let current = true;
    api
      .get<{ data: Project[] }>("/projects", {
        params: { clientId, limit: 100 },
      })
      .then((res) => current && setClientProjects({ clientId, list: res.data.data }))
      .catch((err) => current && showApiError(err, "Failed to load projects"));
    return () => {
      current = false;
    };
  }, [form.clientId]);

  // What the project already says it is owed for: its done tasks and its
  // expenses. Both are the project's own routes, so a project that isn't
  // yours answers 404 rather than listing anything.
  useEffect(() => {
    const projectId = form.projectId;
    if (!projectId) return;
    let current = true;
    Promise.all([
      api.get<Task[]>(`/projects/${projectId}/tasks`, {
        params: { status: "done" },
      }),
      api.get<Expense[]>(`/projects/${projectId}/expenses`),
    ])
      .then(([taskRes, expenseRes]) => {
        if (!current) return;
        setProjectWork({
          projectId,
          tasks: taskRes.data,
          expenses: expenseRes.data,
        });
      })
      .catch((err) => current && showApiError(err, "Failed to load suggestions"));
    return () => {
      current = false;
    };
  }, [form.projectId]);

  // "Add line" leaves the cursor in the new row's description, which can only
  // happen once that row exists — so the key to focus is left here and
  // picked up after the render that adds it.
  useEffect(() => {
    const key = focusLine.current;
    if (!key) return;
    focusLine.current = null;
    document.getElementById(`${baseId}-${key}-description`)?.focus();
  }, [lines, baseId]);

  const suggestions = useMemo<Suggestion[]>(() => {
    // Only once what was fetched is what the form is asking about.
    if (projectWork.projectId !== form.projectId) return [];
    return [
      ...projectWork.tasks.map((task) => ({
        key: `task:${task.id}`,
        kind: "task" as const,
        label: task.title,
        description: task.title,
        // A done task says what was done, not what it is worth: the price
        // is the one thing only the person invoicing knows.
        unitPrice: "",
      })),
      ...projectWork.expenses.map((expense) => ({
        key: `expense:${expense.id}`,
        kind: "expense" as const,
        label: `${expense.description}, ${formatMoney(expense.amount, projectCurrency)}`,
        description: expense.description,
        unitPrice: String(expense.amount),
      })),
    ];
  }, [projectWork, form.projectId, projectCurrency]);

  const descriptions = useMemo(
    () => new Set(lines.map((l) => l.description.trim()).filter(Boolean)),
    [lines],
  );
  /**
   * Added once, and it stays added: either this session put it in, or the
   * invoice being edited already carries a line by that name.
   */
  const isAdded = (s: Suggestion) =>
    added.includes(s.key) || descriptions.has(s.description.trim());

  const total = useMemo(
    () =>
      Math.round(lines.reduce((sum, line) => sum + lineTotal(line), 0) * 100) /
      100,
    [lines],
  );

  function setField<K extends keyof typeof form>(key: K, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  /** Changing the client drops the project: it belonged to the old one. */
  function changeClient(clientId: string) {
    setForm((prev) => ({ ...prev, clientId, projectId: "" }));
    setFieldErrors((prev) => ({ ...prev, clientId: undefined }));
  }

  const updateLine = useCallback(
    (key: string, field: keyof LineError, value: string) => {
      setLines((prev) =>
        prev.map((line) => (line.key === key ? { ...line, [field]: value } : line)),
      );
      setLineErrors((prev) =>
        prev[key]?.[field] ? { ...prev, [key]: { ...prev[key], [field]: undefined } } : prev,
      );
      setLinesProblem("");
    },
    [],
  );

  function addLine() {
    const line = freshLine();
    setLines((prev) => [...prev, line]);
    setLinesProblem("");
    focusLine.current = line.key;
  }

  function removeLine(key: string) {
    setLines((prev) => prev.filter((line) => line.key !== key));
    setLineErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function addSuggestion(s: Suggestion) {
    const line = freshLine({ description: s.description, unitPrice: s.unitPrice });
    setLines((prev) => {
      // The one empty row a new invoice opens with is the row to fill in,
      // not a row to push down.
      const blank = prev.length === 1 && !prev[0].description && !prev[0].unitPrice;
      return blank ? [line] : [...prev, line];
    });
    setAdded((prev) => [...prev, s.key]);
    setLinesProblem("");
  }

  /** Everything wrong with the form, each piece against its own field. */
  function validate() {
    const fields: { clientId?: string; dueDate?: string } = {};
    if (!form.clientId) fields.clientId = "Choose a client.";
    if (!form.dueDate) fields.dueDate = "Choose a due date.";

    const perLine: Record<string, LineError> = {};
    for (const line of lines) {
      const problems: LineError = {};
      if (!line.description.trim()) problems.description = "Describe this line.";
      if (!(quantityOf(line) > 0)) problems.quantity = "More than 0.";
      if (!(priceOf(line) > 0)) problems.unitPrice = "More than 0.";
      if (Object.keys(problems).length) perLine[line.key] = problems;
    }

    const problem =
      lines.length === 0
        ? "Add at least one line to save this invoice."
        : Object.keys(perLine).length
          ? "Some lines are incomplete."
          : "";

    setFieldErrors(fields);
    setLineErrors(perLine);
    setLinesProblem(problem);
    return !Object.keys(fields).length && !problem;
  }

  async function save(status: string) {
    if (!validate()) {
      toast.error("Check the highlighted fields.");
      return;
    }
    setSaving(true);
    const body = {
      clientId: form.clientId,
      projectId: form.projectId,
      dueDate: form.dueDate,
      status,
      notes: form.notes,
      // Always sent, so what was on screen is what is stored. The API
      // refuses a change once the invoice is no longer a draft.
      currency,
    };
    const items = lines.map((line) => ({
      description: line.description.trim(),
      quantity: quantityOf(line),
      unitPrice: priceOf(line),
    }));
    try {
      let id: string;
      if (invoice) {
        await api.patch(`/invoices/${invoice.id}`, {
          ...toPatch(body, CLEARABLE),
          items,
        });
        id = invoice.id;
        toast.success("Invoice updated");
      } else {
        const res = await api.post<{ id: string }>("/invoices", {
          ...stripEmpty(body),
          items,
        });
        id = res.data.id;
        toast.success(
          status === "sent" ? "Invoice saved and marked as sent" : "Invoice saved",
        );
      }
      // Saved, so leaving is no longer losing anything.
      setSaved(true);
      router.push(`/invoices/${id}`);
    } catch (err) {
      showApiError(err, "Failed to save the invoice");
      setSaving(false);
    }
  }

  const projectTitle = projects.find((p) => p.id === form.projectId)?.title;
  const back = invoice
    ? { href: `/invoices/${invoice.id}`, label: invoice.invoiceNumber }
    : presetProjectId
      ? { href: `/projects/${presetProjectId}`, label: projectTitle ?? "Project" }
      : { href: "/invoices", label: "Invoices" };
  const cancelHref = back.href;

  return (
    <div className="space-y-6">
      <PageHeader
        title={invoice ? `Edit ${invoice.invoiceNumber}` : "New invoice"}
        back={back}
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          // Enter in a text box is the first button's job, and on a new
          // invoice that is the one that also sends it — too much for a
          // stray keypress, so Enter saves what is being written instead.
          save(editing ? form.status : "draft");
        }}
        className="flex flex-wrap items-start gap-6"
      >
        {/* The form proper. 999 against the summary's 1: the summary keeps
            its 300px and the form takes everything else, until there isn't
            600px for it and the two stack. */}
        <section
          aria-label="Invoice details"
          className="min-w-0 grow-[999] basis-[600px] rounded-[14px] border border-rule bg-paper p-5 sm:p-[26px]"
        >
          {/* Sent and overdue stay editable (roadmap 5.5), but the client
              may be holding the old version. */}
          {editing && (invoice?.status === "sent" || invoice?.status === "overdue") && (
            <p
              role="note"
              className="mb-5 rounded-[9px] border border-mark bg-mark/25 px-4 py-3 text-sm text-ink"
            >
              This invoice has already been sent: the client may already have
              this version. If you change it, send them the new one.
            </p>
          )}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
            <SelectField
              label="Client"
              required
              value={form.clientId}
              onChange={changeClient}
              error={fieldErrors.clientId}
            >
              <option value="">Choose a client…</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName}
                </option>
              ))}
            </SelectField>

            <SelectField
              label="Project"
              value={form.projectId}
              onChange={(v) => setField("projectId", v)}
            >
              <option value="">No project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </SelectField>

            <Field
              label="Due date"
              type="date"
              required
              value={form.dueDate}
              onChange={(v) => setField("dueDate", v)}
              error={fieldErrors.dueDate}
            />

            <SelectField
              label="Currency"
              value={currency}
              onChange={(v) => setField("currency", v)}
              disabled={currencyLocked}
              hint={
                currencyLocked
                  ? "Fixed once the invoice has been sent."
                  : selectedProject && currency !== selectedProject.currency
                    ? `Not the project's currency (${selectedProject.currency}): it won't count against the budget.`
                    : undefined
              }
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {currencyLabel(c)}
                </option>
              ))}
            </SelectField>

            {editing && (
              <SelectField
                label="Status"
                value={form.status}
                onChange={(v) => setField("status", v)}
              >
                {EDIT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {statusLabel(s)}
                  </option>
                ))}
              </SelectField>
            )}
          </div>

          {/* Line items. A ledger, like every other list in the app: a 2px
              ink rule on top and a rule between rows. */}
          <div className="mt-6 border-t-2 border-ink">
            <div
              className="invoice-line hidden border-b border-rule py-2.5 text-[13px] text-ink-soft md:grid"
              aria-hidden="true"
            >
              <span>Description</span>
              <span className="text-right">Qty</span>
              <span className="text-right">Unit price</span>
              <span className="text-right">Line total</span>
              <span />
            </div>

            {lines.map((line, index) => {
              const errors = lineErrors[line.key] ?? {};
              const id = (field: string) => `${baseId}-${line.key}-${field}`;
              const errorId = (field: string) => `${id(field)}-error`;
              return (
                <div
                  key={line.key}
                  // A row from md up; a card of its own on a phone, where
                  // five columns in 390px would be five unusable boxes.
                  className="invoice-line mt-3 grid grid-cols-2 gap-3 rounded-[11px] border border-rule p-3 md:mt-0 md:rounded-none md:border-0 md:border-b md:border-rule md:p-0 md:py-2.5"
                >
                  <div className="col-span-2 min-w-0 md:col-span-1">
                    <LineLabel htmlFor={id("description")} index={index + 1}>
                      Description
                    </LineLabel>
                    <input
                      id={id("description")}
                      value={line.description}
                      onChange={(e) => updateLine(line.key, "description", e.target.value)}
                      placeholder="What this line is for"
                      aria-invalid={errors.description ? true : undefined}
                      aria-describedby={errors.description ? errorId("description") : undefined}
                      className={LINE_INPUT}
                    />
                    <LineError id={errorId("description")}>{errors.description}</LineError>
                  </div>

                  <div className="col-span-2 min-w-0 md:col-span-1">
                    <LineLabel htmlFor={id("quantity")} index={index + 1}>
                      Quantity
                    </LineLabel>
                    <input
                      id={id("quantity")}
                      inputMode="decimal"
                      value={line.quantity}
                      onChange={(e) => updateLine(line.key, "quantity", e.target.value)}
                      aria-invalid={errors.quantity ? true : undefined}
                      aria-describedby={errors.quantity ? errorId("quantity") : undefined}
                      className={`${LINE_INPUT} num text-right`}
                    />
                    <LineError id={errorId("quantity")}>{errors.quantity}</LineError>
                  </div>

                  <div className="col-span-2 min-w-0 md:col-span-1">
                    <LineLabel htmlFor={id("unitPrice")} index={index + 1}>
                      Unit price ({currency})
                    </LineLabel>
                    <input
                      id={id("unitPrice")}
                      inputMode="decimal"
                      placeholder="0.00"
                      value={line.unitPrice}
                      onChange={(e) => updateLine(line.key, "unitPrice", e.target.value)}
                      aria-invalid={errors.unitPrice ? true : undefined}
                      aria-describedby={errors.unitPrice ? errorId("unitPrice") : undefined}
                      className={`${LINE_INPUT} num text-right`}
                    />
                    <LineError id={errorId("unitPrice")}>{errors.unitPrice}</LineError>
                  </div>

                  <div className="num flex items-center gap-2 whitespace-nowrap font-semibold md:block md:text-right">
                    <span className="text-[13px] font-normal text-ink-soft md:hidden">
                      Line total
                    </span>
                    {money(lineTotal(line))}
                  </div>

                  <div className="flex justify-end md:justify-center">
                    <button
                      type="button"
                      onClick={() => removeLine(line.key)}
                      className="inline-flex h-11 items-center gap-1.5 rounded-[9px] px-2 text-sm font-semibold text-ink-soft hover:bg-due-soft hover:text-due md:h-10 md:w-10 md:justify-center md:px-0"
                    >
                      <svg
                        className="h-4 w-4 shrink-0"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                        aria-hidden="true"
                      >
                        <path strokeLinecap="round" d="M6 6l12 12M18 6 6 18" />
                      </svg>
                      <span className="md:sr-only">Remove line {index + 1}</span>
                    </button>
                  </div>
                </div>
              );
            })}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={addLine}
                className="h-11 rounded-[9px] border border-dashed border-ink-soft px-4 text-[15px] font-semibold text-ink hover:bg-ledger"
              >
                Add line
              </button>
              {/* The running total, under the lines it adds up. */}
              <div className="flex items-baseline gap-3">
                <span className="text-sm text-ink-soft">Total</span>
                <output
                  aria-live="polite"
                  className="num font-display text-[22px] font-extrabold tracking-[-0.02em] sm:text-2xl"
                >
                  {money(total)}
                </output>
              </div>
            </div>
            {linesProblem && (
              <p role="alert" className="mt-3 rounded-lg bg-due-soft px-3 py-2 text-sm text-due">
                {linesProblem}
              </p>
            )}
          </div>

          <div className="mt-6">
            <TextareaField
              label="Notes for the client"
              value={form.notes}
              onChange={(v) => setField("notes", v)}
              rows={3}
              placeholder="Payment terms, bank details…"
            />
          </div>
        </section>

        <aside className="flex min-w-0 grow basis-[300px] flex-col gap-6">
          {form.projectId && (
            <section
              aria-labelledby={`${baseId}-suggested`}
              className="rounded-[14px] border border-rule bg-paper p-5 sm:p-[26px]"
            >
              <h2 id={`${baseId}-suggested`} className="text-sm font-semibold text-ink">
                Suggested from this project
              </h2>
              <p className="mt-1 text-[13px] text-ink-soft">
                Its done tasks and its expenses. Adding one leaves the amount to you.
              </p>
              {suggestions.length === 0 ? (
                <p className="mt-3 text-sm text-ink-soft">
                  Nothing to suggest: this project has no done tasks and no expenses yet.
                </p>
              ) : (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {suggestions.map((s) => {
                    const done = isAdded(s);
                    return (
                      <li key={s.key} className="min-w-0 max-w-full">
                        <button
                          type="button"
                          disabled={done}
                          title={s.label}
                          onClick={() => addSuggestion(s)}
                          className={`flex h-10 max-w-full items-center gap-1.5 rounded-full border px-3.5 text-left text-sm ${
                            done
                              ? "cursor-default border-paid-soft bg-paid-soft text-paid"
                              : "border-rule bg-paper text-ink hover:bg-ledger"
                          }`}
                        >
                          <span aria-hidden="true">{done ? "✓" : "+"}</span>
                          <span className="min-w-0 truncate">{s.label}</span>
                          <span className="sr-only">
                            {done ? " — added" : ` — add as a line (${s.kind})`}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          <section
            aria-labelledby={`${baseId}-summary`}
            className="flex flex-col gap-3.5 rounded-[14px] border border-rule bg-paper p-5 sm:p-[26px]"
          >
            <h2 id={`${baseId}-summary`} className="sr-only">
              Summary
            </h2>
            <SummaryRow label="Number">
              {invoice ? invoice.invoiceNumber : "Set when you save"}
            </SummaryRow>
            {/* There is no issue-date column: an invoice is dated by the day
                it was created (roadmap Phase 5 can make it a real field). */}
            <SummaryRow label="Issue date">
              {formatDate(invoice ? invoice.createdAt : new Date())}
            </SummaryRow>
            <SummaryRow label="Lines">{lines.length}</SummaryRow>
            <div className="flex items-baseline justify-between border-t-2 border-ink pt-3.5">
              <span className="text-[15px] text-ink-soft">Total</span>
              <span className="num font-display text-[28px] font-extrabold tracking-[-0.02em]">
                {money(total)}
              </span>
            </div>

            {editing ? (
              <button type="submit" disabled={saving} className={`${PRIMARY_BUTTON} justify-center disabled:opacity-60`}>
                {saving ? "Saving…" : "Save changes"}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => save("sent")}
                  className={`${PRIMARY_BUTTON} justify-center disabled:opacity-60`}
                >
                  {saving ? "Saving…" : "Save and mark as sent"}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className={`${SECONDARY_BUTTON} justify-center disabled:opacity-60`}
                >
                  {saving ? "Saving…" : "Save draft"}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => leave(cancelHref)}
              className="h-11 rounded-[9px] px-4 text-[15px] font-semibold text-ink-soft hover:text-ink"
            >
              Cancel
            </button>
          </section>
        </aside>
      </form>

      {leaveDialog}
    </div>
  );
}

/** The line inputs: the shared control, one notch smaller, 42px like the design. */
const LINE_INPUT =
  "h-[42px] w-full rounded-lg border border-rule bg-paper px-3 text-[15px] text-ink placeholder:text-ink-soft outline-none transition focus:border-ink focus:ring-1 focus:ring-inset focus:ring-ink";

/**
 * A line cell's label. Real and unique per row — the name reads "Quantity,
 * line 2", so two rows' cells can be told apart — and visible on the phone
 * cards, where the column headings above are not there to explain them.
 * Only the short half is on screen: "Quantity, line 2" over a 150px box
 * wraps to three lines and says nothing the card doesn't already show.
 */
function LineLabel({
  htmlFor,
  index,
  children,
}: {
  htmlFor: string;
  index: number;
  children: React.ReactNode;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="mb-1 block text-[13px] font-semibold text-ink-soft md:sr-only"
    >
      {children}
      <span className="sr-only">, line {index}</span>
      <span className="text-due"> *</span>
    </label>
  );
}

function LineError({ id, children }: { id: string; children?: string }) {
  if (!children) return null;
  return (
    <p id={id} className="mt-1 text-xs text-due">
      {children}
    </p>
  );
}

function SummaryRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-[15px] text-ink-soft">
      <span>{label}</span>
      <span className="num text-right text-ink">{children}</span>
    </div>
  );
}

/** React's key is not part of the form's content, so it is not a change. */
function stripKey(line: Line) {
  return {
    description: line.description,
    quantity: line.quantity,
    unitPrice: line.unitPrice,
  };
}
