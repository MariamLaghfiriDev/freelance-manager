"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import api from "@/lib/axios";
import toast from "react-hot-toast";
import { CURRENCY, formatMoney } from "@/lib/format";
import { statusLabel, statusPill } from "@/lib/status";
import { stripEmpty, toPatch } from "@/lib/payload";
import { isNotFound, showApiError } from "@/lib/api-error";
import { NotFoundPanel } from "@/components/not-found-panel";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field, SelectField, TextareaField } from "@/components/form-fields";

interface Project {
  id: string;
  title: string;
  description: string | null;
  status: string;
  startDate: string | null;
  endDate: string | null;
  budget: number | null;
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

/** Emptying one of these in an edit form clears it on the server. */
const CLEARABLE_TASK = ["description", "dueDate"] as const;
const CLEARABLE_EXPENSE = ["category"] as const;

const TASK_STATUSES = ["todo", "in_progress", "done"];
const PROJECT_STATUSES = ["pending", "in_progress", "completed", "cancelled"];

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
  const [id, setId] = useState<string | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [tab, setTab] = useState<"tasks" | "expenses">("tasks");
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);

  // Status control + the warning shown when tasks are still open
  const [savingStatus, setSavingStatus] = useState(false);
  const [confirmComplete, setConfirmComplete] = useState(false);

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

  useEffect(() => {
    params.then(({ id }) => setId(id));
  }, [params]);

  useEffect(() => {
    if (!id) return;
    Promise.all([
      api.get<Project>(`/projects/${id}`),
      api.get<Task[]>(`/projects/${id}/tasks`),
      api.get<Expense[]>(`/projects/${id}/expenses`),
    ])
      .then(([p, t, e]) => {
        setProject(p.data);
        setTasks(t.data);
        setExpenses(e.data);
      })
      .catch((err) => {
        // A deleted project is not an error to toast over an empty page.
        if (isNotFound(err)) setMissing(true);
        else showApiError(err, "Failed to load project");
      })
      .finally(() => setLoading(false));
  }, [id]);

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

  // Tasks
  function openAddTask() { setEditingTask(null); setTaskForm({ title: "", description: "", status: "todo", dueDate: "" }); setShowTaskForm(true); }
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
        setTasks((prev) => [res.data, ...prev]);
        toast.success("Task added");
      }
      setShowTaskForm(false);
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
    } catch (err) { showApiError(err, "Failed to delete expense"); }
    finally { setDeletingExpenseId(null); }
  }

  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div className="w-6 h-6 rounded-full border-2 border-ink border-t-transparent animate-spin" />
    </div>
  );

  if (missing || !project) {
    return <NotFoundPanel item="project" backHref="/projects" backLabel="Back to projects" />;
  }

  return (
    <div className="max-w-4xl space-y-6">
      {/* Back */}
      <Link href="/projects" className="inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink-soft transition-colors">
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
        </svg>
        Projects
      </Link>

      {/* Project header */}
      <div className="bg-paper border border-rule rounded-xl shadow-sm px-6 py-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-lg font-semibold text-ink">{project.title}</h1>
              <span className={statusPill(project.status)}>
                {statusLabel(project.status)}
              </span>
            </div>
            {project.client && <p className="text-sm text-ink-soft mt-0.5">{project.client.fullName}</p>}
            {project.description && <p className="text-sm text-ink-soft mt-2">{project.description}</p>}
          </div>
          {project.budget && (
            <div className="shrink-0 sm:text-right">
              <p className="text-xs text-ink-soft">Budget</p>
              <p className="text-lg font-semibold text-ink">{formatMoney(project.budget)}</p>
            </div>
          )}
        </div>

        {/* Status: change it here instead of going back to the Edit form. */}
        <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-rule pt-4">
          <div className="space-y-1.5">
            <label htmlFor="project-status" className="block text-[13px] font-medium text-ink-soft">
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
              className="h-11 rounded-[9px] bg-paid px-4 text-sm font-semibold text-paper transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {savingStatus ? "Saving…" : "Mark project as completed"}
            </button>
          )}

          {openTasks > 0 && (
            <p className="text-xs text-ink-soft">
              {openTasks} {openTasks === 1 ? "task is" : "tasks are"} still open
            </p>
          )}
        </div>
        {(project.startDate || project.endDate) && (
          <div className="flex flex-wrap gap-x-6 gap-y-1 mt-4 pt-4 border-t border-rule text-xs text-ink-soft">
            {project.startDate && <span>Start: <span className="text-ink-soft">{new Date(project.startDate).toLocaleDateString()}</span></span>}
            {project.endDate && <span>End: <span className="text-ink-soft">{new Date(project.endDate).toLocaleDateString()}</span></span>}
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex max-w-full gap-1 overflow-x-auto bg-ledger p-1 rounded-lg w-fit">
          {(["tasks", "expenses"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors ${tab === t ? "bg-paper text-ink shadow-sm" : "text-ink-soft hover:text-ink"}`}
            >
              {t === "tasks" ? `Tasks (${tasks.length})` : `Expenses (${expenses.length})`}
            </button>
          ))}
        </div>
        <button
          onClick={tab === "tasks" ? openAddTask : openAddExpense}
          className="flex items-center gap-2 bg-ink hover:bg-ink/90 text-paper text-sm font-medium px-4 py-2 rounded-lg transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          Add {tab === "tasks" ? "Task" : "Expense"}
        </button>
      </div>

      {/* Tasks tab */}
      {tab === "tasks" && (
        <div className="bg-paper border border-rule rounded-xl shadow-sm overflow-hidden">
          {tasks.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-40">
              <p className="text-sm text-ink-soft">No tasks yet</p>
              <button onClick={openAddTask} className="mt-2 text-sm text-ink hover:underline">Add first task</button>
            </div>
          ) : (
            <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <thead>
                <tr className="border-b border-rule bg-ledger/60">
                  <th className="text-left px-5 py-3 text-xs font-medium text-ink-soft uppercase tracking-wide">Task</th>
                  <th className="text-left px-5 py-3 text-xs font-medium text-ink-soft uppercase tracking-wide">Status</th>
                  <th className="text-left px-5 py-3 text-xs font-medium text-ink-soft uppercase tracking-wide">Due</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {tasks.map((t) => (
                  <tr key={t.id} className="hover:bg-ledger/60 transition-colors">
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-ink">{t.title}</p>
                      {t.description && <p className="text-xs text-ink-soft mt-0.5 truncate max-w-64">{t.description}</p>}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className={statusPill(t.status)}>
                        {statusLabel(t.status)}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-ink-soft text-xs">
                      {t.dueDate ? new Date(t.dueDate).toLocaleDateString() : "—"}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-2">
                        <button onClick={() => openEditTask(t)} className="text-xs text-ink-soft hover:text-ink px-2.5 py-1 rounded-md hover:bg-ledger transition-colors">Edit</button>
                        <button onClick={() => setConfirmDeleteTask(t)} disabled={deletingTaskId === t.id} className="text-xs text-ink-soft hover:text-due px-2.5 py-1 rounded-md hover:bg-due-soft transition-colors disabled:opacity-50">
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>
      )}

      {/* Expenses tab */}
      {tab === "expenses" && (
        <div className="space-y-3">
          {totalExpenses > 0 && (
            <div className="bg-ledger border border-rule rounded-lg px-4 py-3 flex items-center justify-between">
              <span className="text-sm text-ink-soft">Total expenses</span>
              <span className="text-sm font-semibold text-ink">{formatMoney(totalExpenses)}</span>
            </div>
          )}
          <div className="bg-paper border border-rule rounded-xl shadow-sm overflow-hidden">
            {expenses.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-40">
                <p className="text-sm text-ink-soft">No expenses yet</p>
                <button onClick={openAddExpense} className="mt-2 text-sm text-ink hover:underline">Log first expense</button>
              </div>
            ) : (
              <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] text-sm">
                <thead>
                  <tr className="border-b border-rule bg-ledger/60">
                    <th className="text-left px-5 py-3 text-xs font-medium text-ink-soft uppercase tracking-wide">Description</th>
                    <th className="text-left px-5 py-3 text-xs font-medium text-ink-soft uppercase tracking-wide">Category</th>
                    <th className="text-left px-5 py-3 text-xs font-medium text-ink-soft uppercase tracking-wide">Date</th>
                    <th className="text-left px-5 py-3 text-xs font-medium text-ink-soft uppercase tracking-wide">Amount</th>
                    <th className="px-5 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {expenses.map((ex) => (
                    <tr key={ex.id} className="hover:bg-ledger/60 transition-colors">
                      <td className="px-5 py-3.5 font-medium text-ink">{ex.description}</td>
                      <td className="px-5 py-3.5 text-ink-soft">{ex.category ?? "—"}</td>
                      <td className="px-5 py-3.5 text-ink-soft text-xs">{new Date(ex.date).toLocaleDateString()}</td>
                      <td className="px-5 py-3.5 font-medium text-ink">{formatMoney(ex.amount)}</td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-2">
                          <button onClick={() => openEditExpense(ex)} className="text-xs text-ink-soft hover:text-ink px-2.5 py-1 rounded-md hover:bg-ledger transition-colors">Edit</button>
                          <button onClick={() => setConfirmDeleteExpense(ex)} disabled={deletingExpenseId === ex.id} className="text-xs text-ink-soft hover:text-due px-2.5 py-1 rounded-md hover:bg-due-soft transition-colors disabled:opacity-50">
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}
          </div>
        </div>
      )}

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

      {/* Task Modal */}
      {showTaskForm && (
        <Modal title={editingTask ? "Edit Task" : "Add Task"} onClose={() => setShowTaskForm(false)}>
          <form onSubmit={handleTaskSubmit} className="space-y-4">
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
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowTaskForm(false)} className="px-4 py-2 text-sm text-ink-soft hover:bg-ledger rounded-lg transition-colors">Cancel</button>
              <button type="submit" disabled={savingTask} className="px-4 py-2 text-sm font-medium bg-ink hover:bg-ink/90 text-paper rounded-lg transition-colors disabled:opacity-60">
                {savingTask ? "Saving…" : editingTask ? "Save changes" : "Add task"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Expense Modal */}
      {showExpenseForm && (
        <Modal title={editingExpense ? "Edit Expense" : "Log Expense"} onClose={() => setShowExpenseForm(false)}>
          <form onSubmit={handleExpenseSubmit} className="space-y-4">
            <Field label="Description" value={expenseForm.description} onChange={(v) => setExpenseForm((p) => ({ ...p, description: v }))} required placeholder="Software license" />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={`Amount (${CURRENCY})`} value={expenseForm.amount} onChange={(v) => setExpenseForm((p) => ({ ...p, amount: v }))} type="number" required placeholder="0" />
              <Field label="Date" value={expenseForm.date} onChange={(v) => setExpenseForm((p) => ({ ...p, date: v }))} type="date" required />
            </div>
            <Field label="Category" value={expenseForm.category} onChange={(v) => setExpenseForm((p) => ({ ...p, category: v }))} placeholder="e.g. Software, Travel" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowExpenseForm(false)} className="px-4 py-2 text-sm text-ink-soft hover:bg-ledger rounded-lg transition-colors">Cancel</button>
              <button type="submit" disabled={savingExpense} className="px-4 py-2 text-sm font-medium bg-ink hover:bg-ink/90 text-paper rounded-lg transition-colors disabled:opacity-60">
                {savingExpense ? "Saving…" : editingExpense ? "Save changes" : "Log expense"}
              </button>
            </div>
          </form>
        </Modal>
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
