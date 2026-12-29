"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import api from "@/lib/axios";
import toast from "react-hot-toast";
import { formatDate, formatMoney } from "@/lib/format";
import { statusLabel, statusPill } from "@/lib/status";
import { stripEmpty, toPatch } from "@/lib/payload";
import { isNotFound, showApiError } from "@/lib/api-error";
import { NotFoundPanel } from "@/components/not-found-panel";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field, SelectField, TextareaField } from "@/components/form-fields";
import { SidePanel } from "@/components/side-panel";
import { ProjectPanel } from "@/components/project-panel";
import { PageHeader, PRIMARY_BUTTON, SECONDARY_BUTTON } from "@/components/page-header";

interface Project {
  id: string;
  title: string;
  description: string | null;
  status: string;
  startDate: string | null;
  endDate: string | null;
  budget: number | null;
  /** Budget and expenses are in it; new invoices from it start in it (5.4). */
  currency: string;
  clientId: string;
  client: { fullName: string } | null;
}

interface Task {
  id: string;
  title: string;
  description: string | null;
  status: string;
  dueDate: string | null;
}

interface Expense {
  id: string;
  description: string;
  amount: number;
  date: string;
  category: string | null;
}

interface Invoice {
  id: string;
  invoiceNumber: string;
  status: string;
  totalAmount: number;
  currency: string;
  dueDate: string;
}

/** What GET /projects/:id/summary answers with (roadmap 4.6). */
interface Summary {
  /** The project's currency: every figure below is in it. */
  currency: string;
  budget: number | null;
  invoiced: number;
  paid: number;
  expenses: number;
  openTasks: number;
  doneTasks: number;
  /** Invoices in other currencies: listed, never counted against the budget. */
  otherCurrencies: { currency: string; invoiced: number; paid: number }[];
}

/** Emptying one of these in an edit form clears it on the server. */
const CLEARABLE_TASK = ["description", "dueDate"] as const;
const CLEARABLE_EXPENSE = ["category"] as const;

const TASK_STATUSES = ["todo", "in_progress", "done"];
const PROJECT_STATUSES = ["pending", "in_progress", "completed", "cancelled"];

/**
 * What the project has cost and earned, against its budget (roadmap 4.6,
 * design/screens/Project.html).
 *
 * The bar is only drawn when there is a budget to measure against — with no
 * budget there is no proportion, and a full-width bar would be a lie. The
 * amounts are written out underneath either way, because a bar says "about
 * half" and an invoice needs the number.
 */
function BudgetBar({ summary }: { summary: Summary | null }) {
  if (!summary) return null;
  const { budget, invoiced, paid, expenses, currency, otherCurrencies } = summary;
  const money = (amount: number) => formatMoney(amount, currency);
  const pct = (amount: number) =>
    budget && budget > 0 ? Math.min(100, Math.round((amount / budget) * 100)) : 0;
  const overspent = budget !== null && budget > 0 && expenses > budget;

  const figures: { label: string; value: number; tone?: string }[] = [
    ...(budget !== null ? [{ label: "Budget", value: budget }] : []),
    { label: "Invoiced", value: invoiced },
    { label: "Paid", value: paid, tone: paid > 0 ? "text-paid" : undefined },
    {
      label: "Expenses",
      value: expenses,
      tone: overspent ? "text-due" : undefined,
    },
  ];

  return (
    <section
      aria-labelledby="budget"
      className="rounded-[14px] border border-rule bg-paper px-5 py-5 sm:px-[26px]"
    >
      <h2 id="budget" className="sr-only">
        Budget
      </h2>
      <div className="flex flex-wrap gap-x-10 gap-y-4">
        {figures.map((f) => (
          <div key={f.label}>
            <div className="text-sm text-ink-soft">{f.label}</div>
            <div
              className={`num font-display text-2xl font-bold sm:text-[28px] ${f.tone ?? ""}`}
            >
              {money(f.value)}
            </div>
          </div>
        ))}
      </div>

      {budget !== null && budget > 0 && (
        <div
          className="mt-4 flex h-3 overflow-hidden rounded-md bg-ledger"
          role="img"
          aria-label={`${pct(invoiced)}% of the budget invoiced, ${pct(expenses)}% spent on expenses`}
        >
          <span className="bg-ink" style={{ width: `${pct(invoiced)}%` }} />
          <span className="bg-due" style={{ width: `${pct(expenses)}%` }} />
        </div>
      )}

      {/* The same thing in words, which is what you would say out loud. */}
      <p className="mt-2.5 text-sm text-ink-soft">
        {budget !== null ? (
          <>
            <span className="num">{money(invoiced)}</span> invoiced of{" "}
            <span className="num">{money(budget)}</span>
            {paid > 0 && (
              <>
                , <span className="num">{money(paid)}</span> paid
              </>
            )}
            {expenses > 0 && (
              <span className={overspent ? "text-due" : undefined}>
                , <span className="num">{money(expenses)}</span> spent on
                expenses{overspent ? " — over the budget" : ""}
              </span>
            )}
          </>
        ) : (
          <>
            <span className="num">{money(invoiced)}</span> invoiced,{" "}
            <span className="num">{money(paid)}</span> paid,{" "}
            <span className="num">{money(expenses)}</span> spent on
            expenses. No budget set for this project.
          </>
        )}
      </p>

      {/* Invoices in another currency can't be set against this budget, and
          adding them in would be wrong, so they are listed on their own. */}
      {otherCurrencies.length > 0 && (
        <p className="mt-2 text-sm text-ink-soft">
          Also invoiced in other currencies, not counted against the budget:{" "}
          {otherCurrencies.map((o, i) => (
            <span key={o.currency}>
              {i > 0 && "; "}
              <span className="num">{formatMoney(o.invoiced, o.currency)}</span>
              {o.paid > 0 && (
                <>
                  {" "}
                  (<span className="num">{formatMoney(o.paid, o.currency)}</span> paid)
                </>
              )}
            </span>
          ))}
          .
        </p>
      )}
    </section>
  );
}

/**
 * The one centred dialog left on this page: completing a project with tasks
 * still open is a question, not a form, so it stays in the middle of the
 * screen. The task and expense forms moved to SidePanel in 4.4b.
 */
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/30 p-4 sm:items-center">
      <div className="my-auto max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-paper shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-rule">
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          <button onClick={onClose} className="text-ink-soft hover:text-ink-soft transition-colors">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export default function ProjectDetailPage({ params }: PageProps<"/projects/[id]">) {
  const router = useRouter();
  const [id, setId] = useState<string | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);

  // Status control + the warning shown when tasks are still open
  const [savingStatus, setSavingStatus] = useState(false);
  const [confirmComplete, setConfirmComplete] = useState(false);

  // The project itself: the list rows became plain links in 4.5, so editing
  // and deleting a project live here now, as they do for a client.
  const [editingProject, setEditingProject] = useState(false);
  const [confirmDeleteProject, setConfirmDeleteProject] = useState(false);
  const [deletingProject, setDeletingProject] = useState(false);

  // Task form
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [taskForm, setTaskForm] = useState({ title: "", description: "", status: "todo", dueDate: "" });
  const [savingTask, setSavingTask] = useState(false);
  const [deletingTaskId, setDeletingTaskId] = useState<string | null>(null);
  const [confirmDeleteTask, setConfirmDeleteTask] = useState<Task | null>(null);

  // Expense form
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [expenseForm, setExpenseForm] = useState({ description: "", amount: "", date: "", category: "" });
  const [savingExpense, setSavingExpense] = useState(false);
  const [deletingExpenseId, setDeletingExpenseId] = useState<string | null>(null);
  const [confirmDeleteExpense, setConfirmDeleteExpense] = useState<Expense | null>(null);

  // The checklist: what is being typed into the new-task box, and which
  // tasks have a toggle in flight (so a double click cannot race itself).
  const [draft, setDraft] = useState("");
  const [addingTask, setAddingTask] = useState(false);
  const [toggling, setToggling] = useState<Set<string>>(new Set());

  useEffect(() => {
    params.then(({ id }) => setId(id));
  }, [params]);

  /** The project with its tasks and expenses, re-read after an edit. */
  const reload = useCallback(async () => {
    if (!id) return;
    try {
      const [p, t, e, s, i] = await Promise.all([
        api.get<Project>(`/projects/${id}`),
        api.get<Task[]>(`/projects/${id}/tasks`),
        api.get<Expense[]>(`/projects/${id}/expenses`),
        api.get<Summary>(`/projects/${id}/summary`),
        api.get<{ data: Invoice[] }>("/invoices", {
          params: { projectId: id, limit: 100 },
        }),
      ]);
      setProject(p.data);
      setTasks(t.data);
      setExpenses(e.data);
      setSummary(s.data);
      setInvoices(i.data.data);
    } catch (err) {
      // A deleted project is not an error to toast over an empty page.
      if (isNotFound(err)) setMissing(true);
      else showApiError(err, "Failed to load project");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    reload();
  }, [reload]);

  async function deleteProject() {
    if (!project) return;
    setDeletingProject(true);
    try {
      await api.delete(`/projects/${project.id}`);
      toast.success("Project deleted");
      router.push("/projects");
    } catch (err) {
      showApiError(err, "Failed to delete project");
      setDeletingProject(false);
    }
  }

  // Status
  const openTasks = tasks.filter((t) => t.status !== "done").length;

  async function saveStatus(status: string) {
    if (!id) return;
    setSavingStatus(true);
    try {
      const res = await api.patch<Project>(`/projects/${id}`, { status });
      setProject(res.data);
      setConfirmComplete(false);
      toast.success(
        status === "completed"
          ? "Project marked as completed"
          : `Project set to ${statusLabel(status).toLowerCase()}`,
      );
    } catch (err) {
      showApiError(err, "Failed to change the status");
    } finally {
      setSavingStatus(false);
    }
  }

  /** Completing a project with unfinished tasks is worth a second look. */
  function requestComplete() {
    if (openTasks > 0) setConfirmComplete(true);
    else saveStatus("completed");
  }

  /**
   * The money figures, re-read after anything that moves them. Cheaper than
   * reloading the page: one request, and the lists already know what
   * changed.
   */
  const refreshSummary = useCallback(async () => {
    if (!id) return;
    try {
      const res = await api.get<Summary>(`/projects/${id}/summary`);
      setSummary(res.data);
    } catch {
      // The figures are a read-out, not the thing just saved: a failure
      // here must not look like the save failed.
    }
  }, [id]);

  /**
   * Tick a task done, or back to to-do (roadmap 4.6).
   *
   * The row changes under the pointer and the request follows; if it fails
   * the tick goes back where it was and the toast says why, which is the
   * only honest way to show an optimistic update.
   */
  async function toggleTask(task: Task) {
    if (!id || toggling.has(task.id)) return;
    const next = task.status === "done" ? "todo" : "done";
    setToggling((prev) => new Set(prev).add(task.id));
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, status: next } : t)),
    );
    try {
      const res = await api.patch<Task>(`/projects/${id}/tasks/${task.id}`, {
        status: next,
      });
      setTasks((prev) => prev.map((t) => (t.id === task.id ? res.data : t)));
      refreshSummary();
    } catch (err) {
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, status: task.status } : t)),
      );
      showApiError(err, "Failed to change the task");
    } finally {
      setToggling((prev) => {
        const next = new Set(prev);
        next.delete(task.id);
        return next;
      });
    }
  }

  /** Add a task by typing a title and pressing Enter. */
  async function addDraftTask() {
    const title = draft.trim();
    if (!id || !title || addingTask) return;
    setAddingTask(true);
    try {
      const res = await api.post<Task>(`/projects/${id}/tasks`, { title });
      setTasks((prev) => [...prev, res.data]);
      setDraft("");
      refreshSummary();
    } catch (err) {
      showApiError(err, "Failed to add the task");
    } finally {
      setAddingTask(false);
    }
  }

  // Tasks. Adding one is the inline box above the list; the panel is for
  // the fields that box has no room for, so it only ever opens on a task
  // that already exists.
  function openEditTask(t: Task) { setEditingTask(t); setTaskForm({ title: t.title, description: t.description ?? "", status: t.status, dueDate: t.dueDate ? t.dueDate.slice(0, 10) : "" }); setShowTaskForm(true); }

  async function handleTaskSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!id) return;
    setSavingTask(true);
    // No projectId in the body: it comes from the URL (/projects/:id/tasks).
    try {
      if (editingTask) {
        const res = await api.patch<Task>(`/projects/${id}/tasks/${editingTask.id}`, toPatch(taskForm, CLEARABLE_TASK));
        setTasks((prev) => prev.map((t) => t.id === editingTask.id ? res.data : t));
        toast.success("Task updated");
      } else {
        const res = await api.post<Task>(`/projects/${id}/tasks`, stripEmpty(taskForm));
        setTasks((prev) => [...prev, res.data]);
        toast.success("Task added");
      }
      setShowTaskForm(false);
      refreshSummary();
    } catch (err) { showApiError(err, "Failed to save task"); }
    finally { setSavingTask(false); }
  }

  async function handleDeleteTask(task: Task) {
    if (!id) return;
    setDeletingTaskId(task.id);
    try {
      await api.delete(`/projects/${id}/tasks/${task.id}`);
      setTasks((prev) => prev.filter((t) => t.id !== task.id));
      setConfirmDeleteTask(null);
      toast.success("Task deleted");
      refreshSummary();
    } catch (err) { showApiError(err, "Failed to delete task"); }
    finally { setDeletingTaskId(null); }
  }

  // Expenses
  function openAddExpense() { setEditingExpense(null); setExpenseForm({ description: "", amount: "", date: "", category: "" }); setShowExpenseForm(true); }
  function openEditExpense(ex: Expense) { setEditingExpense(ex); setExpenseForm({ description: ex.description, amount: String(ex.amount), date: ex.date.slice(0, 10), category: ex.category ?? "" }); setShowExpenseForm(true); }

  async function handleExpenseSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!id) return;
    setSavingExpense(true);
    // No projectId in the body: it comes from the URL (/projects/:id/expenses).
    const body = {
      description: expenseForm.description,
      date: expenseForm.date,
      category: expenseForm.category,
      amount: Number(expenseForm.amount),
    };
    try {
      if (editingExpense) {
        const res = await api.patch<Expense>(`/projects/${id}/expenses/${editingExpense.id}`, toPatch(body, CLEARABLE_EXPENSE));
        setExpenses((prev) => prev.map((ex) => ex.id === editingExpense.id ? res.data : ex));
        toast.success("Expense updated");
      } else {
        const res = await api.post<Expense>(`/projects/${id}/expenses`, stripEmpty(body));
        setExpenses((prev) => [res.data, ...prev]);
        toast.success("Expense added");
      }
      setShowExpenseForm(false);
      refreshSummary();
    } catch (err) { showApiError(err, "Failed to save expense"); }
    finally { setSavingExpense(false); }
  }

  async function handleDeleteExpense(expense: Expense) {
    if (!id) return;
    setDeletingExpenseId(expense.id);
    try {
      await api.delete(`/projects/${id}/expenses/${expense.id}`);
      setExpenses((prev) => prev.filter((ex) => ex.id !== expense.id));
      setConfirmDeleteExpense(null);
      toast.success("Expense deleted");
      refreshSummary();
    } catch (err) { showApiError(err, "Failed to delete expense"); }
    finally { setDeletingExpenseId(null); }
  }

  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
  const paidInvoiceCount = invoices.filter((i) => i.status === "paid").length;
  const doneCount = tasks.filter((t) => t.status === "done").length;
  // What is left to do comes first; what is finished settles underneath.
  const orderedTasks = [
    ...tasks.filter((t) => t.status !== "done"),
    ...tasks.filter((t) => t.status === "done"),
  ];

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div className="w-6 h-6 rounded-full border-2 border-ink border-t-transparent animate-spin" />
    </div>
  );

  if (missing || !project) {
    return <NotFoundPanel item="project" backHref="/projects" backLabel="Back to projects" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={project.title}
        back={{ href: "/projects", label: "All projects" }}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {project.client && (
              <Link
                href={`/clients/${project.clientId}`}
                className="font-semibold text-ink hover:underline"
              >
                {project.client.fullName}
              </Link>
            )}
            {(project.startDate || project.endDate) && (
              <span className="num">
                {project.startDate && formatDate(project.startDate)}
                {project.startDate && project.endDate && " – "}
                {project.endDate && formatDate(project.endDate)}
              </span>
            )}
            <span className={statusPill(project.status)}>
              {statusLabel(project.status)}
            </span>
          </span>
        }
        actions={
          <>
            <div className="space-y-1.5">
              <label htmlFor="project-status" className="sr-only">
                Status
              </label>
              <select
                id="project-status"
                value={project.status}
                disabled={savingStatus}
                onChange={(e) => saveStatus(e.target.value)}
                className="h-11 rounded-[9px] border border-rule bg-paper px-3 text-sm text-ink outline-none focus:border-ink disabled:opacity-60"
              >
                {PROJECT_STATUSES.map((value) => (
                  <option key={value} value={value}>{statusLabel(value)}</option>
                ))}
              </select>
            </div>
            {project.status !== "completed" && (
              <button
                type="button"
                onClick={requestComplete}
                disabled={savingStatus}
                className="inline-flex h-11 shrink-0 items-center rounded-[9px] bg-paid px-4 text-[15px] font-semibold text-paper transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {savingStatus ? "Saving…" : "Mark project as completed"}
              </button>
            )}
            <button type="button" onClick={() => setEditingProject(true)} className={SECONDARY_BUTTON}>
              Edit
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteProject(true)}
              className="inline-flex h-11 shrink-0 items-center rounded-[9px] border border-rule bg-paper px-4 text-[15px] font-semibold text-due hover:bg-due-soft"
            >
              Delete
            </button>
          </>
        }
      />

      {project.description && (
        <p className="max-w-[70ch] text-ink-soft">{project.description}</p>
      )}

      {/* What the project has cost and earned */}
      <BudgetBar summary={summary} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:items-start">
        {/* Tasks: a checklist, ticked in one click */}
        {/* min-w-0: a grid item will not shrink below its min-content width
            by default, and a task title is `nowrap` once truncated, so
            without this the column grows past a phone's screen. */}
        <section
          aria-labelledby="tasks"
          className="min-w-0 rounded-[14px] border border-rule bg-paper px-5 py-5 sm:px-[26px]"
        >
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="tasks" className="font-display text-[21px] font-semibold">
              Tasks
            </h2>
            <span className="num text-sm text-ink-soft">
              {doneCount} of {tasks.length} done
            </span>
          </div>

          <form
            className="mt-3.5 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              addDraftTask();
            }}
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-label="New task"
              placeholder="Add a task and press Enter"
              className="h-[46px] min-w-0 flex-1 rounded-[9px] border border-rule bg-paper px-3.5 text-[15px] outline-none placeholder:text-ink-soft focus:border-ink"
            />
            <button
              type="submit"
              disabled={addingTask || !draft.trim()}
              className="inline-flex h-[46px] shrink-0 items-center rounded-[9px] bg-ink px-4 text-[15px] font-semibold text-paper hover:bg-ink/90 disabled:opacity-40"
            >
              Add task
            </button>
          </form>

          {tasks.length === 0 ? (
            <p className="mt-4 text-ink-soft">No tasks yet. Add the first one above.</p>
          ) : (
            <ul className="mt-2">
              {orderedTasks.map((t) => {
                const done = t.status === "done";
                return (
                  <li
                    key={t.id}
                    className="flex items-center gap-3.5 border-b border-ledger py-3 last:border-0"
                  >
                    <input
                      type="checkbox"
                      checked={done}
                      disabled={toggling.has(t.id)}
                      onChange={() => toggleTask(t)}
                      aria-label={t.title}
                      className="h-[22px] w-[22px] shrink-0 accent-paid"
                    />
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block truncate text-base ${done ? "text-ink-soft line-through" : "text-ink"}`}
                      >
                        {t.title}
                      </span>
                      {t.description && (
                        <span className="block truncate text-[13px] text-ink-soft">
                          {t.description}
                        </span>
                      )}
                    </span>
                    {t.dueDate && (
                      <span className="num hidden shrink-0 text-[13px] text-ink-soft sm:block">
                        {formatDate(t.dueDate)}
                      </span>
                    )}
                    <span className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        onClick={() => openEditTask(t)}
                        className="rounded-md px-2.5 py-1 text-xs text-ink-soft transition-colors hover:bg-ledger hover:text-ink"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteTask(t)}
                        disabled={deletingTaskId === t.id}
                        className="rounded-md px-2.5 py-1 text-xs text-ink-soft transition-colors hover:bg-due-soft hover:text-due disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="flex min-w-0 flex-col gap-6">
          {/* Expenses */}
          <section
            aria-labelledby="expenses"
            className="rounded-[14px] border border-rule bg-paper px-5 py-5 sm:px-[26px]"
          >
            <h2 id="expenses" className="font-display text-[21px] font-semibold">
              Expenses
            </h2>
            <div className="mt-2.5">
              {expenses.length === 0 ? (
                <p className="py-2 text-ink-soft">Nothing spent on this project yet.</p>
              ) : (
                expenses.map((ex) => (
                  <div
                    key={ex.id}
                    className="flex items-center justify-between gap-3 border-b border-ledger py-2.5"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{ex.description}</span>
                      <span className="num block text-[13px] text-ink-soft">
                        {formatDate(ex.date)}
                        {ex.category && ` · ${ex.category}`}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      <span className="num">{formatMoney(ex.amount, project.currency)}</span>
                      <button
                        type="button"
                        onClick={() => openEditExpense(ex)}
                        className="rounded-md px-2 py-1 text-xs text-ink-soft transition-colors hover:bg-ledger hover:text-ink"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteExpense(ex)}
                        disabled={deletingExpenseId === ex.id}
                        className="rounded-md px-2 py-1 text-xs text-ink-soft transition-colors hover:bg-due-soft hover:text-due disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </span>
                  </div>
                ))
              )}
              <div className="flex justify-between pt-3 font-bold">
                <span>Total</span>
                <span className="num">{formatMoney(totalExpenses, project.currency)}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={openAddExpense}
              className="mt-3.5 h-11 w-full rounded-[9px] border border-dashed border-ink-soft/60 text-[15px] font-semibold text-ink hover:bg-ledger"
            >
              Log expense
            </button>
          </section>

          {/* The project's invoices */}
          <section
            aria-labelledby="invoices"
            className="rounded-[14px] border border-rule bg-paper px-5 py-5 sm:px-[26px]"
          >
            <h2 id="invoices" className="font-display text-[21px] font-semibold">
              Invoices
            </h2>
            <div className="mt-2.5">
              {invoices.length === 0 ? (
                <p className="py-2 text-ink-soft">Nothing invoiced for this project yet.</p>
              ) : (
                invoices.map((inv) => (
                  <Link
                    key={inv.id}
                    href={`/invoices/${inv.id}`}
                    className="flex items-center justify-between gap-3 border-b border-ledger py-2.5 hover:bg-ledger/50"
                  >
                    <span className="min-w-0">
                      <span className="num block font-semibold">{inv.invoiceNumber}</span>
                      <span className="num block text-[13px] text-ink-soft">
                        Due {formatDate(inv.dueDate)}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2.5">
                      <span className="num">{formatMoney(inv.totalAmount, inv.currency)}</span>
                      <span className={statusPill(inv.status)}>{statusLabel(inv.status)}</span>
                    </span>
                  </Link>
                ))
              )}
            </div>
            <Link
              href={`/invoices/new?clientId=${project.clientId}&projectId=${project.id}`}
              className={`mt-3.5 w-full justify-center ${PRIMARY_BUTTON}`}
            >
              Create invoice from this project
            </Link>
          </section>
        </div>
      </div>

      {/* Completing with unfinished tasks */}
      {confirmComplete && (
        <Modal title="Mark project as completed?" onClose={() => setConfirmComplete(false)}>
          <p className="text-sm text-ink-soft">
            {openTasks === 1
              ? "1 task on this project is not done yet."
              : `${openTasks} tasks on this project are not done yet.`}{" "}
            Completing the project leaves them as they are.
          </p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmComplete(false)}
              className="h-11 rounded-[9px] border border-rule bg-paper px-4 text-sm font-semibold text-ink-soft transition-colors hover:text-ink"
            >
              Keep working on it
            </button>
            <button
              type="button"
              onClick={() => saveStatus("completed")}
              disabled={savingStatus}
              className="h-11 rounded-[9px] bg-paid px-4 text-sm font-semibold text-paper transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {savingStatus ? "Saving…" : "Complete it anyway"}
            </button>
          </div>
        </Modal>
      )}

      {/* Task form */}
      {showTaskForm && (
        <SidePanel
          title={editingTask ? "Edit task" : "Add task"}
          submitLabel={editingTask ? "Save changes" : "Add task"}
          busy={savingTask}
          onClose={() => setShowTaskForm(false)}
          onSubmit={handleTaskSubmit}
        >
          <Field label="Title" value={taskForm.title} onChange={(v) => setTaskForm((p) => ({ ...p, title: v }))} required placeholder="Task name" />
          <SelectField label="Status" value={taskForm.status} onChange={(v) => setTaskForm((p) => ({ ...p, status: v }))}>
            {TASK_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
          </SelectField>
          <Field label="Due date" value={taskForm.dueDate} onChange={(v) => setTaskForm((p) => ({ ...p, dueDate: v }))} type="date" />
          <TextareaField
            label="Description"
            value={taskForm.description}
            onChange={(v) => setTaskForm((p) => ({ ...p, description: v }))}
            rows={2}
            placeholder="Optional details…"
          />
        </SidePanel>
      )}

      {/* Expense form */}
      {showExpenseForm && (
        <SidePanel
          title={editingExpense ? "Edit expense" : "Log expense"}
          submitLabel={editingExpense ? "Save changes" : "Log expense"}
          busy={savingExpense}
          onClose={() => setShowExpenseForm(false)}
          onSubmit={handleExpenseSubmit}
        >
          <Field label="Description" value={expenseForm.description} onChange={(v) => setExpenseForm((p) => ({ ...p, description: v }))} required placeholder="Software license" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={`Amount (${project.currency})`} value={expenseForm.amount} onChange={(v) => setExpenseForm((p) => ({ ...p, amount: v }))} type="number" required placeholder="0.00" />
            <Field label="Date" value={expenseForm.date} onChange={(v) => setExpenseForm((p) => ({ ...p, date: v }))} type="date" required />
          </div>
          <Field label="Category" value={expenseForm.category} onChange={(v) => setExpenseForm((p) => ({ ...p, category: v }))} placeholder="e.g. Software, Travel" />
        </SidePanel>
      )}

      {editingProject && (
        <ProjectPanel
          project={project}
          onClose={() => setEditingProject(false)}
          onSaved={() => {
            setEditingProject(false);
            reload();
          }}
        />
      )}

      {/* Deleting a project unlinks its invoices, which would change a paid
          one (5.5): explained instead of offered. The API refuses too. */}
      {confirmDeleteProject && paidInvoiceCount > 0 && (
        <ConfirmDialog
          title="This project can't be deleted"
          message={`${project.title} has ${paidInvoiceCount === 1 ? "1 paid invoice" : `${paidInvoiceCount} paid invoices`}, and deleting the project would change ${paidInvoiceCount === 1 ? "it" : "them"}. Mark ${paidInvoiceCount === 1 ? "it" : "them"} as unpaid first if this project really has to go.`}
          onCancel={() => setConfirmDeleteProject(false)}
        />
      )}
      {confirmDeleteProject && paidInvoiceCount === 0 && (
        <ConfirmDialog
          title="Delete project"
          message={`Delete ${project.title}? Its tasks and expenses will be deleted too, and its invoices will no longer be linked to a project. This can't be undone.`}
          busy={deletingProject}
          onCancel={() => setConfirmDeleteProject(false)}
          onConfirm={deleteProject}
        />
      )}

      {/* Confirm before deleting a task or an expense */}
      {confirmDeleteTask && (
        <ConfirmDialog
          title="Delete task"
          message={`Delete ${confirmDeleteTask.title}? This can't be undone.`}
          busy={deletingTaskId === confirmDeleteTask.id}
          onCancel={() => setConfirmDeleteTask(null)}
          onConfirm={() => handleDeleteTask(confirmDeleteTask)}
        />
      )}
      {confirmDeleteExpense && (
        <ConfirmDialog
          title="Delete expense"
          message={`Delete ${confirmDeleteExpense.description}? This can't be undone.`}
          busy={deletingExpenseId === confirmDeleteExpense.id}
          onCancel={() => setConfirmDeleteExpense(null)}
          onConfirm={() => handleDeleteExpense(confirmDeleteExpense)}
        />
      )}
    </div>
  );
}
