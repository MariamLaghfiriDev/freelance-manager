// API smoke test: exercises every endpoint and the known risk scenarios.
// Usage: node smoke.mjs http://localhost:3001
const BASE = process.argv[2] ?? 'http://localhost:3001';
const results = [];
const stamp = Date.now();

// Since roadmap 3.2 the limit is 120/min per route, with 5/min kept on
// /auth/login and /auth/register (this script uses 4 and 3 of them). A repeat
// run inside the same minute can still trip the auth limit, so retry on 429.
async function call(method, path, body, token, attempt = 0) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 429 && attempt < 5) {
    console.log(`      (429 on ${method} ${path} - waiting 61s for the rate limit)`);
    await new Promise((r) => setTimeout(r, 61000));
    return call(method, path, body, token, attempt + 1);
  }
  let data = null;
  const text = await res.text();
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

// GET /clients, /projects and /invoices are paginated: the rows live in
// `.data`, alongside total/page/limit/totalPages.
function rows(payload) {
  return Array.isArray(payload?.data) ? payload.data : [];
}
function isPaginated(payload) {
  return (
    Array.isArray(payload?.data) &&
    typeof payload?.total === 'number' &&
    typeof payload?.page === 'number' &&
    typeof payload?.limit === 'number' &&
    typeof payload?.totalPages === 'number'
  );
}

function check(name, cond, detail) {
  results.push({ name, pass: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  -> ' + String(JSON.stringify(detail)).slice(0, 220)}`);
}

const due = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);

// Paid invoices block deleting their client (5.5): cleanup marks them unpaid
// first, the way a person would.
async function deleteClient(id, token) {
  const res = await call('GET', `/invoices?clientId=${id}&status=paid&limit=100`, null, token);
  for (const invoice of rows(res.data)) {
    await call('PATCH', `/invoices/${invoice.id}`, { status: 'sent' }, token);
  }
  return call('DELETE', `/clients/${id}`, null, token);
}

// --- Root / health
let r = await call('GET', '/');
check('GET / responds 200 (health)', r.status === 200, r);

// --- Auth
const emailA = `alice${stamp}@test.com`;
r = await call('POST', '/auth/register', { fullName: 'Alice', email: emailA, password: 'secret123' });
check('register A', r.status === 201 && r.data.token, r);
const tokA = r.data.token;
const emailB = `bob${stamp}@test.com`;
r = await call('POST', '/auth/register', { fullName: 'Bob', email: emailB, password: 'secret123' });
let tokB = r.data.token; // replaced after B's password change below
check('register B', !!tokB, r);
r = await call('POST', '/auth/register', { fullName: 'Alice2', email: emailA.toUpperCase(), password: 'secret123' });
check('duplicate email with different case is rejected (409)', r.status === 409, r);
r = await call('POST', '/auth/login', { email: emailA, password: 'wrong' });
check('login wrong password -> 401', r.status === 401, r);
r = await call('POST', '/auth/login', { email: emailA, password: 'secret123' });
check('login ok', r.status === 201 && r.data.token, r);
check('login response does not leak password hash', !JSON.stringify(r.data).includes('$2b$'), r.data);
r = await call('GET', '/clients');
check('protected route without token -> 401', r.status === 401, r);

// --- Own account (roadmap 5.1)
r = await call('GET', '/auth/me', null, tokA);
check('GET /auth/me returns the signed-in user', r.status === 200 && r.data?.email === emailA && r.data?.fullName === 'Alice', r);
check('GET /auth/me does not leak the password hash', !('password' in (r.data ?? {})) && !JSON.stringify(r.data).includes('$2b$'), r.data);
r = await call('GET', '/auth/me');
check('GET /auth/me without a token -> 401', r.status === 401, r);
r = await call('PATCH', '/users/me', { fullName: '  Bob Builder  ' }, tokB);
check('PATCH /users/me renames (trimmed), only that user', r.status === 200 && r.data?.user?.fullName === 'Bob Builder' && r.data?.user?.email === emailB, r);
check('a rename returns no new token', r.status === 200 && !('token' in (r.data ?? {})), r.data);
r = await call('GET', '/auth/me', null, tokA);
check("renaming B leaves A's name alone", r.data?.fullName === 'Alice', r.data);
r = await call('PATCH', '/users/me', { fullName: null }, tokB);
check('PATCH /users/me fullName: null -> 400', r.status === 400, r);
r = await call('PATCH', '/users/me', { email: 'other@test.com' }, tokB);
check('PATCH /users/me does not take an email (400)', r.status === 400, r);
r = await call('PATCH', '/users/me', { newPassword: 'brand-new-1' }, tokB);
check('a new password without the current one -> 400', r.status === 400, r);
r = await call('PATCH', '/users/me', { currentPassword: 'secret123', newPassword: 'short' }, tokB);
check('a new password shorter than 8 -> 400', r.status === 400, r);
r = await call('PATCH', '/users/me', { currentPassword: 'wrong-one', newPassword: 'brand-new-1' }, tokB);
check('a wrong current password -> 400 (not 401, which signs the user out)', r.status === 400, r);
r = await call('PATCH', '/users/me', { currentPassword: 'secret123', newPassword: 'brand-new-1' }, tokB);
check('change password with the right current one', r.status === 200 && !JSON.stringify(r.data).includes('$2b$'), r);
const newTokB = r.data?.token;
check('a password change returns a new token', typeof newTokB === 'string' && newTokB !== tokB, r.data);
r = await call('GET', '/auth/me', null, tokB);
check('the token from before the change now gets 401', r.status === 401, r);
r = await call('GET', '/clients', null, tokB);
check('...on every protected route', r.status === 401, r);
r = await call('GET', '/auth/me', null, newTokB);
check('the new token keeps this session working', r.status === 200 && r.data?.email === emailB, r);
r = await call('GET', '/auth/me', null, tokA);
check("B's password change leaves A's session alone", r.status === 200, r);
tokB = newTokB;
r = await call('POST', '/auth/login', { email: emailB, password: 'secret123' });
check('the old password no longer signs in', r.status === 401, r);
r = await call('POST', '/auth/login', { email: emailB, password: 'brand-new-1' });
check('the new password signs in', r.status === 201 && r.data?.token && r.data?.user?.fullName === 'Bob Builder', r);
const loginTokB = r.data?.token;
r = await call('GET', '/auth/me', null, loginTokB);
check('a token from signing in after the change works', r.status === 200, r);

// --- Clients
r = await call('POST', '/clients', { fullName: 'Acme Corp', email: 'acme@x.com', company: 'Acme' }, tokA);
check('create client', r.status === 201, r);
const clientA = r.data.id;
r = await call('POST', '/clients', { fullName: 'Bob Client' }, tokB);
const clientB = r.data.id;
r = await call('GET', '/clients', null, tokA);
check('list clients is paginated ({data,total,page,limit,totalPages})', isPaginated(r.data), r.data);
check('list clients (only own)', r.status === 200 && rows(r.data).length === 1, r);
r = await call('GET', `/clients/${clientB}`, null, tokA);
check('cannot read other user client -> 404', r.status === 404, r);
r = await call('GET', '/clients/not-a-uuid', null, tokA);
check('malformed id -> 400 (not 500)', r.status === 400, r);
r = await call('PATCH', `/clients/${clientA}`, { phone: '+212600000000' }, tokA);
check('update client', r.status === 200 && r.data.phone, r);

// --- Projects
r = await call('POST', '/projects', { title: 'Website', clientId: clientA, budget: 1500.5, startDate: '2026-12-01', endDate: '2026-12-31' }, tokA);
check('create project', r.status === 201, r);
const projA = r.data.id;
r = await call('GET', `/projects/${projA}`, null, tokA);
check('budget returned as number on read', typeof r.data.budget === 'number', r.data.budget);
r = await call('POST', '/projects', { title: 'Steal', clientId: clientB }, tokA);
check("cannot create project on another user's client", r.status === 404 || r.status === 400 || r.status === 403, r);
r = await call('POST', '/projects', { title: 'Bad dates', clientId: clientA, startDate: '2026-12-31', endDate: '2026-01-01' }, tokA);
check('endDate before startDate rejected', r.status === 400, r);
r = await call('GET', '/projects?status=bogus', null, tokA);
check('invalid status filter -> 400 (not 500)', r.status === 400, r);
r = await call('GET', '/projects?status=pending', null, tokA);
check('filter projects by status', r.status === 200, r);
check('filtered projects are paginated', isPaginated(r.data), r.data);
check('status filter actually filters', rows(r.data).every((p) => p.status === 'pending'), rows(r.data).map((p) => p.status));
r = await call('GET', '/projects?page=1&limit=1', null, tokA);
check('pagination defaults/limits apply', r.status === 200 && rows(r.data).length <= 1 && r.data?.limit === 1, r.data);
r = await call('POST', '/projects', { title: 'Bob proj', clientId: clientB }, tokB);
const projB = r.data.id;

// --- Tasks
r = await call('POST', `/projects/${projA}/tasks`, { title: 'Design mockups' }, tokA);
check('create task without projectId in body (comes from URL)', r.status === 201, r);
const taskA = r.data?.id;
r = await call('POST', `/projects/${projA}/tasks`, { title: 'With projectId', projectId: projA }, tokA);
check('projectId in a task body is rejected (400)', r.status === 400, r);
r = await call('GET', `/projects/${projA}/tasks`, null, tokA);
check('list tasks (plain array, not paginated)', r.status === 200 && Array.isArray(r.data) && r.data.length >= 1, r);
r = await call('GET', `/projects/${projB}/tasks/${taskA}`, null, tokA);
check('task not reachable through a different project URL', r.status === 404, r);
r = await call('PATCH', `/projects/${projA}/tasks/${taskA}`, { projectId: projB }, tokA);
check("cannot move task into another user's project (projectId not accepted)", r.status === 400, r);
r = await call('PATCH', `/projects/${projA}/tasks/${taskA}`, { status: 'done' }, tokA);
check('update task status', r.status === 200, r);

// --- Expenses
r = await call('POST', `/projects/${projA}/expenses`, { description: 'Hosting', amount: 25.5, date: '2026-12-02' }, tokA);
check('create expense without projectId in body', r.status === 201, r);
const expA = r.data?.id;
r = await call('POST', `/projects/${projA}/expenses`, { description: 'With projectId', amount: 1, date: '2026-12-02', projectId: projA }, tokA);
check('projectId in an expense body is rejected (400)', r.status === 400, r);
r = await call('GET', `/projects/${projA}/expenses/${expA}`, null, tokA);
check('expense amount returned as number on read', typeof r.data?.amount === 'number', r.data?.amount);
r = await call('PATCH', `/projects/${projA}/expenses/${expA}`, { projectId: projB }, tokA);
check("cannot move expense into another user's project (projectId not accepted)", r.status === 400, r);
r = await call('GET', `/projects/${projA}/expenses`, null, tokA);
check('list expenses (plain array, not paginated)', Array.isArray(r.data), r.data);

// --- Invoices
const inv = { clientId: clientA, projectId: projA, dueDate: due, items: [{ description: 'Dev', quantity: 3, unitPrice: 0.1 }, { description: 'Design', quantity: 1, unitPrice: 200 }] };
r = await call('POST', '/invoices', inv, tokA);
check('create invoice (A)', r.status === 201, r);
const invA = r.data?.id;
check('invoice total rounded to cents (200.30)', r.data?.totalAmount === 200.3, r.data?.totalAmount);
check('invoice returns items', Array.isArray(r.data?.items) && r.data.items.length === 2, r.data?.items);
check('invoice totalAmount is a number (not text)', typeof r.data?.totalAmount === 'number', typeof r.data?.totalAmount);
check('invoice item prices are numbers', r.data?.items?.every((i) => typeof i.unitPrice === 'number' && typeof i.total === 'number'), r.data?.items);
r = await call('POST', '/invoices', { ...inv, clientId: clientB, projectId: projB }, tokB);
check("second user's first invoice works (no global number clash)", r.status === 201, r);
r = await call('POST', '/invoices', { ...inv, clientId: clientB, projectId: undefined }, tokA);
check("cannot invoice another user's client", r.status !== 201, r);
r = await call('POST', '/invoices', { ...inv, items: [] }, tokA);
check('invoice with no items rejected', r.status === 400, r);
r = await call('GET', '/invoices', null, tokA);
check('list invoices', r.status === 200, r);
check('list invoices is paginated', isPaginated(r.data), r.data);
r = await call('GET', '/invoices?status=draft', null, tokA);
check('filter invoices by status', r.status === 200 && rows(r.data).every((i) => i.status === 'draft'), r.data);
r = await call('PATCH', `/invoices/${invA}`, { status: 'paid' }, tokA);
check('mark invoice paid', r.status === 200, r);

// --- A paid invoice is locked (roadmap 5.5)
const locked = (res) => res.status === 400 && /paid and locked/.test(JSON.stringify(res.data));
for (const [what, body] of [
  ['its lines', { items: [{ description: 'Extra', quantity: 1, unitPrice: 5 }] }],
  ['its notes', { notes: 'changed after payment' }],
  ['its due date', { dueDate: '2099-12-31' }],
  ['its client', { clientId: clientA }],
  ['its project', { projectId: null }],
  ['its currency', { currency: 'EUR' }],
  ['its status and lines together', { status: 'sent', items: [{ description: 'Sneaky', quantity: 1, unitPrice: 1 }] }],
]) {
  r = await call('PATCH', `/invoices/${invA}`, body, tokA);
  check(`a paid invoice refuses a change to ${what} (400, says why)`, locked(r), r);
}
r = await call('PATCH', `/invoices/${invA}`, { status: 'draft' }, tokA);
check('paid -> draft is refused (400)', r.status === 400, r);
r = await call('DELETE', `/invoices/${invA}`, null, tokA);
check("a paid invoice can't be deleted (400, says why)", r.status === 400 && /can't be deleted/.test(JSON.stringify(r.data)), r);
r = await call('DELETE', `/clients/${clientA}`, null, tokA);
check('a client with a paid invoice cannot be deleted (400)', r.status === 400 && /paid invoice/.test(JSON.stringify(r.data)), r);
r = await call('DELETE', `/projects/${projA}`, null, tokA);
check('a project with a paid invoice cannot be deleted (400)', r.status === 400 && /paid invoice/.test(JSON.stringify(r.data)), r);
r = await call('GET', `/invoices/${invA}`, null, tokA);
check('after all that the paid invoice is untouched', r.data?.status === 'paid' && r.data?.totalAmount === 200.3 && r.data?.items?.length === 2 && r.data?.projectId === projA, r.data);
r = await call('PATCH', `/invoices/${invA}`, { status: 'sent' }, tokA);
check('"Mark as unpaid" sends it back to sent when not yet due', r.status === 200 && r.data?.status === 'sent', r.data);
r = await call('PATCH', `/invoices/${invA}`, { notes: 'unlocked again' }, tokA);
check('once unpaid it can be edited again', r.status === 200 && r.data?.notes === 'unlocked again', r);
r = await call('POST', '/invoices', { clientId: clientA, dueDate: '2020-01-31', status: 'paid', items: [{ description: 'Old job', quantity: 1, unitPrice: 50 }] }, tokA);
const invPastDue = r.data?.id;
r = await call('PATCH', `/invoices/${invPastDue}`, { status: 'sent' }, tokA);
check('"Mark as unpaid" past the due date lands on overdue', r.status === 200 && r.data?.status === 'overdue', r.data);
r = await call('PATCH', `/invoices/${invPastDue}`, { items: [{ description: 'Old job', quantity: 2, unitPrice: 50 }] }, tokA);
check('an overdue invoice stays editable', r.status === 200 && r.data?.totalAmount === 100, r.data);
r = await call('DELETE', `/invoices/${invPastDue}`, null, tokA);
check('and deletable', r.status === 204, r);
// delete then create: number reuse
r = await call('POST', '/invoices', inv, tokA);
const inv2 = r.data?.id;
await call('DELETE', `/invoices/${invA}`, null, tokA);
r = await call('POST', '/invoices', inv, tokA);
check('creating invoice after a deletion does not collide', r.status === 201, r);
if (r.data?.id) await call('PATCH', `/invoices/${r.data.id}`, { status: 'paid' }, tokA);

// --- Dashboard
r = await call('GET', '/dashboard', null, tokA);
check('dashboard', r.status === 200, r);
check('dashboard revenue is a list of { currency, amount } numbers (5.4)', Array.isArray(r.data?.revenue) && Array.isArray(r.data?.unpaid) && r.data.revenue.every((t) => typeof t.currency === 'string' && typeof t.amount === 'number'), r.data?.revenue);

// Needs attention + active projects (4.3). Build something overdue and
// something ending, then read them back.
const yesterday = new Date(Date.now() - 86400000 * 5).toISOString().slice(0, 10);
const inThreeDays = new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10);
r = await call('POST', '/projects', { title: 'Ending soon', clientId: clientA, status: 'in_progress', endDate: inThreeDays }, tokA);
const projEnding = r.data?.id;
check('create a project that ends this week', r.status === 201, r);
await call('POST', `/projects/${projEnding}/tasks`, { title: 'Open one' }, tokA);
await call('POST', `/projects/${projEnding}/tasks`, { title: 'Open two' }, tokA);
r = await call('POST', `/projects/${projEnding}/tasks`, { title: 'Finished' , status: 'done' }, tokA);
check('tasks for the ending project', r.status === 201, r);
r = await call('POST', '/projects', { title: 'Already done', clientId: clientA, status: 'completed' }, tokA);
const projCompleted = r.data?.id;
check('create a completed project', r.status === 201, r);
r = await call('POST', '/invoices', {
  clientId: clientA, dueDate: yesterday, status: 'sent',
  items: [{ description: 'Late work', quantity: 1, unitPrice: 180 }],
}, tokA);
const invLate = r.data?.id;
check('create an invoice that is already past its due date', r.status === 201, r);

r = await call('GET', '/dashboard', null, tokA);
const attention = r.data?.attention ?? [];
const lateItem = attention.find((a) => a.kind === 'invoice' && a.id === invLate);
check('dashboard attention lists the overdue invoice', !!lateItem, attention);
check('the overdue invoice says how late it is', lateItem?.daysOverdue === 5 && lateItem?.amount === 180, lateItem);
check('the overdue invoice names its client', lateItem?.client === 'Acme Corp', lateItem);
const endingItem = attention.find((a) => a.kind === 'project' && a.id === projEnding);
check('dashboard attention lists the project ending this week', !!endingItem, attention);
check('the ending project counts its open tasks', endingItem?.openTasks === 2 && endingItem?.daysLeft === 3, endingItem);
check('attention is capped at 5 and most urgent first', attention.length <= 5 && attention[0]?.kind === 'invoice', attention);

const active = r.data?.activeProjects ?? [];
check('dashboard lists active projects', Array.isArray(active) && active.length > 0 && active.length <= 4, active);
const activeEnding = active.find((p) => p.id === projEnding);
check('an active project carries its task progress', activeEnding?.doneTasks === 1 && activeEnding?.totalTasks === 3, activeEnding);
check('an active project names its client', activeEnding?.client === 'Acme Corp', activeEnding);
check('active projects exclude completed and cancelled', active.every((p) => p.id !== projCompleted), active);
check('dashboard counts every open task', typeof r.data?.totalOpenTasks === 'number' && r.data.totalOpenTasks >= 2, r.data?.totalOpenTasks);

// User B must see none of it.
r = await call('GET', '/dashboard', null, tokB);
check('another user sees no attention items of ours', (r.data?.attention ?? []).every((a) => a.id !== invLate && a.id !== projEnding), r.data?.attention);
check('another user sees none of our active projects', (r.data?.activeProjects ?? []).every((p) => p.id !== projEnding), r.data?.activeProjects);
check('another user has their own open-task count', r.data?.totalOpenTasks === 0, r.data?.totalOpenTasks);
await call('DELETE', `/invoices/${invLate}`, null, tokA);
await call('DELETE', `/projects/${projEnding}`, null, tokA);
await call('DELETE', `/projects/${projCompleted}`, null, tokA);

// --- Projects list: task progress, status counts and the client filter (4.5)
r = await call('POST', '/clients', { fullName: 'Tabs Client' }, tokA);
const clientT = r.data?.id;
r = await call('POST', '/projects', { title: 'Tabs A', clientId: clientT, status: 'in_progress' }, tokA);
const projT = r.data?.id;
check('create a project for the tab counts', r.status === 201, r);
await call('POST', `/projects/${projT}/tasks`, { title: 'One', status: 'done' }, tokA);
await call('POST', `/projects/${projT}/tasks`, { title: 'Two', status: 'done' }, tokA);
await call('POST', `/projects/${projT}/tasks`, { title: 'Three' }, tokA);
r = await call('POST', `/projects/${projT}/tasks`, { title: 'Four' }, tokA);
check('four tasks, two of them done', r.status === 201, r);
await call('POST', '/projects', { title: 'Tabs B', clientId: clientT, status: 'completed' }, tokA);

r = await call('GET', `/projects?clientId=${clientT}`, null, tokA);
check('filter projects by clientId', r.status === 200 && rows(r.data).length === 2, r.data);
check('a filtered project list is still paginated', isPaginated(r.data), r.data);
const rowT = rows(r.data).find((p) => p.id === projT);
check('a project row carries its task progress', rowT?.doneTasks === 2 && rowT?.totalTasks === 4, rowT);
check('task counts are numbers', typeof rowT?.doneTasks === 'number', typeof rowT?.doneTasks);
const noTasks = rows(r.data).find((p) => p.id !== projT);
check('a project with no tasks reads 0 of 0', noTasks?.doneTasks === 0 && noTasks?.totalTasks === 0, noTasks);

const counts = r.data?.statusCounts;
check('the list answers with statusCounts', !!counts, r.data);
check('statusCounts covers every tab, including the empty ones', counts
  && counts.pending === 0 && counts.in_progress === 1
  && counts.completed === 1 && counts.cancelled === 0, counts);
check('statusCounts.all is the total for this client', counts?.all === 2, counts);
r = await call('GET', `/projects?clientId=${clientT}&status=completed`, null, tokA);
check('clientId and status filter together', rows(r.data).length === 1 && rows(r.data)[0].status === 'completed', rows(r.data));
check('the tab counts ignore the status filter', r.data?.statusCounts?.all === 2 && r.data?.statusCounts?.in_progress === 1, r.data?.statusCounts);
r = await call('GET', '/projects', null, tokA);
check('an unfiltered list counts every project', r.data?.statusCounts?.all >= 2, r.data?.statusCounts);

// Invoices take the same filter.
r = await call('POST', '/invoices', { clientId: clientT, dueDate: due, items: [{ description: 'Work', quantity: 1, unitPrice: 40 }] }, tokA);
check('an invoice for the filter test', r.status === 201, r);
r = await call('GET', `/invoices?clientId=${clientT}`, null, tokA);
check('filter invoices by clientId', r.status === 200 && rows(r.data).length === 1 && rows(r.data)[0].clientId === clientT, rows(r.data).map((i) => i.clientId));
check('a filtered invoice list is still paginated', isPaginated(r.data), r.data);

// Another user's clientId must never reach anyone's data.
r = await call('GET', `/projects?clientId=${clientB}`, null, tokA);
check("another user's clientId on /projects -> 404, never their rows", r.status === 404, r);
r = await call('GET', `/invoices?clientId=${clientB}`, null, tokA);
check("another user's clientId on /invoices -> 404, never their rows", r.status === 404, r);
r = await call('GET', `/projects?clientId=${clientT}`, null, tokB);
check("B cannot read A's client's projects", r.status === 404, r);
r = await call('GET', '/projects?clientId=not-a-uuid', null, tokA);
check('a malformed clientId -> 400, not 500', r.status === 400, r);
r = await call('GET', '/projects', null, tokB);
check("B's own tab counts do not include A's projects", (r.data?.statusCounts?.all ?? 0) < 2, r.data?.statusCounts);

// --- Project summary and the projectId invoice filter (4.6)
r = await call('POST', '/clients', { fullName: 'Summary Client' }, tokA);
const clientSum = r.data?.id;
r = await call('POST', '/projects', { title: 'Summary Project', clientId: clientSum, budget: 10000 }, tokA);
const projSum = r.data?.id;
check('create a project with a budget', r.status === 201, r);
await call('POST', `/projects/${projSum}/tasks`, { title: 'Open one' }, tokA);
await call('POST', `/projects/${projSum}/tasks`, { title: 'Open two', status: 'in_progress' }, tokA);
r = await call('POST', `/projects/${projSum}/tasks`, { title: 'Finished', status: 'done' }, tokA);
check('three tasks, one done', r.status === 201, r);
await call('POST', `/projects/${projSum}/expenses`, { description: 'Hosting', amount: 120.25, date: '2026-12-02' }, tokA);
r = await call('POST', `/projects/${projSum}/expenses`, { description: 'Fonts', amount: 80, date: '2026-12-03' }, tokA);
check('two expenses', r.status === 201, r);

const line = (unitPrice) => [{ description: 'Work', quantity: 1, unitPrice }];
await call('POST', '/invoices', { clientId: clientSum, projectId: projSum, dueDate: due, status: 'sent', items: line(4000) }, tokA);
await call('POST', '/invoices', { clientId: clientSum, projectId: projSum, dueDate: due, status: 'paid', items: line(1500) }, tokA);
r = await call('POST', '/invoices', { clientId: clientSum, projectId: projSum, dueDate: due, items: line(999) }, tokA);   // draft
check('sent, paid and draft invoices on the project', r.status === 201, r);

r = await call('GET', `/projects/${projSum}/summary`, null, tokA);
check('GET /projects/:id/summary', r.status === 200, r);
check('summary budget', r.data?.budget === 10000, r.data);
check('summary invoiced counts sent + paid but not the draft (5500)', r.data?.invoiced === 5500, r.data);
check('summary paid counts only paid invoices (1500)', r.data?.paid === 1500, r.data);
check('summary expenses totals them (200.25)', r.data?.expenses === 200.25, r.data);
check('summary splits tasks into open and done', r.data?.openTasks === 2 && r.data?.doneTasks === 1, r.data);
check('summary numbers are numbers, not text', ['invoiced', 'paid', 'expenses'].every((k) => typeof r.data?.[k] === 'number'), r.data);

r = await call('POST', '/projects', { title: 'No budget', clientId: clientSum }, tokA);
const projBare = r.data?.id;
r = await call('GET', `/projects/${projBare}/summary`, null, tokA);
check('a project with no budget reports null, not 0', r.data?.budget === null, r.data);
check('an untouched project is all zeros', r.data?.invoiced === 0 && r.data?.paid === 0 && r.data?.expenses === 0 && r.data?.openTasks === 0, r.data);

r = await call('GET', `/projects/${projSum}/summary`, null, tokB);
check("another user's project summary -> 404", r.status === 404, r);
r = await call('GET', '/projects/not-a-uuid/summary', null, tokA);
check('a malformed id on /summary -> 400, not 500', r.status === 400, r);
r = await call('GET', `/projects/${projB}/summary`, null, tokA);
check("A cannot read B's project summary", r.status === 404, r);

// The invoices list takes a projectId filter, checked the same way.
r = await call('GET', `/invoices?projectId=${projSum}`, null, tokA);
check('filter invoices by projectId', r.status === 200 && rows(r.data).length === 3, rows(r.data).length);
check('every row belongs to that project', rows(r.data).every((i) => i.projectId === projSum), rows(r.data).map((i) => i.projectId));
r = await call('GET', `/invoices?projectId=${projB}`, null, tokA);
check("another user's projectId on /invoices -> 404", r.status === 404, r);
r = await call('GET', `/invoices?projectId=${projSum}&status=paid`, null, tokA);
check('projectId and status filter together', rows(r.data).length === 1 && rows(r.data)[0].status === 'paid', rows(r.data));

// --- Invoices list: the status tab counts (4.8)
// The tabs need a number for every status, including the empty ones, counted
// over the same client/project the page is about but never over the status
// filter the tabs themselves set.
r = await call('POST', '/clients', { fullName: 'Tab Counts Client' }, tokA);
const clientIC = r.data?.id;
check('create a client for the invoice tab counts', r.status === 201, r);
r = await call('POST', '/projects', { title: 'Tab Counts Project', clientId: clientIC }, tokA);
const projIC = r.data?.id;
check('create a project for the invoice tab counts', r.status === 201, r);

const icLine = [{ description: 'Work', quantity: 1, unitPrice: 100 }];
const makeInvoice = (fields) => call('POST', '/invoices', { clientId: clientIC, dueDate: due, items: icLine, ...fields }, tokA);
await makeInvoice({ projectId: projIC });                                  // draft, on the project
await makeInvoice({});                                                     // draft, no project
await makeInvoice({ projectId: projIC, status: 'sent' });                  // sent
await makeInvoice({ projectId: projIC, status: 'paid' });                  // paid
r = await makeInvoice({ projectId: projIC, status: 'sent', dueDate: yesterday }); // becomes overdue
check('five invoices across every status', r.status === 201, r);

r = await call('GET', `/invoices?clientId=${clientIC}`, null, tokA);
check('the invoices list answers with statusCounts', !!r.data?.statusCounts, r.data);
const sameCounts = (counts, want) => !!counts
  && Object.keys(want).length === Object.keys(counts).length
  && Object.entries(want).every(([k, v]) => counts[k] === v);
check('statusCounts covers every tab, including the empty ones', sameCounts(r.data?.statusCounts, { draft: 2, sent: 1, paid: 1, overdue: 1, all: 5 }), r.data?.statusCounts);
check('a sent invoice past its due date is counted as overdue, not sent', r.data?.statusCounts?.overdue === 1 && r.data?.statusCounts?.sent === 1, r.data?.statusCounts);
check('statusCounts.all matches the rows the All tab lists', r.data?.statusCounts?.all === r.data?.total && rows(r.data).length === 5, r.data);
check('every count is a number, not text', Object.values(r.data?.statusCounts ?? {}).every((n) => typeof n === 'number'), r.data?.statusCounts);

r = await call('GET', `/invoices?clientId=${clientIC}&status=paid`, null, tokA);
check('the tab counts ignore the status filter', r.data?.statusCounts?.all === 5 && r.data?.statusCounts?.draft === 2, r.data?.statusCounts);
check('but the rows do not', rows(r.data).length === 1 && rows(r.data)[0].status === 'paid', rows(r.data));

r = await call('GET', `/invoices?projectId=${projIC}`, null, tokA);
check('the tab counts respect projectId', sameCounts(r.data?.statusCounts, { draft: 1, sent: 1, paid: 1, overdue: 1, all: 4 }), r.data?.statusCounts);
r = await call('GET', '/invoices', null, tokA);
check('an unfiltered list counts every invoice', r.data?.statusCounts?.all === r.data?.total && r.data.statusCounts.all >= 5, r.data?.statusCounts);

// The counts are per user: B's tabs must not know about A's invoices.
r = await call('GET', '/invoices', null, tokB);
check("another user's tab counts only count their own invoices", r.data?.statusCounts?.all === r.data?.total && r.data.statusCounts.all < 5, r.data?.statusCounts);
r = await call('GET', `/invoices?clientId=${clientIC}`, null, tokB);
check("another user's clientId on the invoices list -> 404, never counts", r.status === 404, r);
r = await call('GET', `/invoices?projectId=${projIC}`, null, tokB);
check("another user's projectId on the invoices list -> 404, never counts", r.status === 404, r);
await deleteClient(clientIC, tokA);

// --- Clients list: search, project count and "still owed" (4.4)
const searchCompany = `Atlas Industries ${stamp}`;
r = await call('POST', '/clients', { fullName: 'Salma Bennani', company: searchCompany, email: `salma${stamp}@atlas.ma` }, tokA);
const clientS = r.data?.id;
check('create a client to search for', r.status === 201, r);
r = await call('GET', `/clients?search=${encodeURIComponent(searchCompany)}`, null, tokA);
check('search by company finds the client', rows(r.data).length === 1 && rows(r.data)[0].id === clientS, r.data);
check('a search result is still paginated', isPaginated(r.data), r.data);
r = await call('GET', `/clients?search=${encodeURIComponent('atlas industries')}`, null, tokA);
check('search is case-insensitive', rows(r.data).some((c) => c.id === clientS), rows(r.data).map((c) => c.company));
r = await call('GET', '/clients?search=SALMA', null, tokA);
check('search matches the full name too', rows(r.data).some((c) => c.id === clientS), rows(r.data).map((c) => c.fullName));
r = await call('GET', `/clients?search=${encodeURIComponent(`salma${stamp}@atlas.ma`)}`, null, tokA);
check('search matches the email too', rows(r.data).some((c) => c.id === clientS), rows(r.data).map((c) => c.email));
r = await call('GET', `/clients?search=nothing-matches-${stamp}`, null, tokA);
check('a search with no match returns an empty page, not an error', r.status === 200 && rows(r.data).length === 0 && r.data?.total === 0, r.data);
r = await call('GET', '/clients?search=' + 'x'.repeat(200), null, tokA);
check('an over-long search term is rejected (400), not run', r.status === 400, r);

// Two projects and four invoices: only sent + overdue count towards "owed".
await call('POST', '/projects', { title: 'Search proj 1', clientId: clientS }, tokA);
r = await call('POST', '/projects', { title: 'Search proj 2', clientId: clientS }, tokA);
check('projects for the searchable client', r.status === 201, r);
const owedItems = (unitPrice) => [{ description: 'Work', quantity: 1, unitPrice }];
r = await call('POST', '/invoices', { clientId: clientS, dueDate: due, status: 'sent', items: owedItems(100) }, tokA);
check('a sent invoice for that client', r.status === 201, r);
r = await call('POST', '/invoices', { clientId: clientS, dueDate: yesterday, status: 'sent', items: owedItems(80.5) }, tokA);
const invOverdue = r.data?.id;
check('an invoice already past its due date', r.status === 201, r);
await call('POST', '/invoices', { clientId: clientS, dueDate: due, items: owedItems(500) }, tokA);          // draft
r = await call('POST', '/invoices', { clientId: clientS, dueDate: due, status: 'paid', items: owedItems(900) }, tokA);
check('a draft and a paid invoice that must not count', r.status === 201, r);

// /dashboard re-flags overdue invoices; ask for it so the status is current.
await call('GET', '/dashboard', null, tokA);
r = await call('GET', `/invoices/${invOverdue}`, null, tokA);
check('the late invoice is now overdue', r.data?.status === 'overdue', r.data?.status);

r = await call('GET', `/clients?search=${encodeURIComponent(searchCompany)}`, null, tokA);
const rowS = rows(r.data)[0];
check('the client row counts its projects', rowS?.projectCount === 2, rowS);
check('"still owed" sums the sent and overdue invoices only (180.50 MAD)', JSON.stringify(rowS?.owed) === JSON.stringify([{ currency: 'MAD', amount: 180.5 }]), rowS?.owed);
check('"still owed" amounts are numbers, not text', rowS?.owed?.every((t) => typeof t.amount === 'number'), rowS?.owed);
check('the row still carries the fields the list showed before', rowS?.fullName === 'Salma Bennani' && rowS?.company === searchCompany, rowS);

// Owed is per user: B lists their own client and sees none of A's money, even
// though B's invoice is for the same amount on their own client.
await call('POST', '/invoices', { clientId: clientB, dueDate: due, status: 'sent', items: owedItems(77) }, tokB);
r = await call('GET', '/clients', null, tokB);
const rowB = rows(r.data).find((c) => c.id === clientB);
check("another user's list shows only their own owed total", JSON.stringify(rowB?.owed) === JSON.stringify([{ currency: 'MAD', amount: 77 }]), rowB?.owed);
check("another user's list cannot see A's clients", rows(r.data).every((c) => c.id !== clientS), rows(r.data).map((c) => c.id));
r = await call('GET', `/clients?search=${encodeURIComponent(searchCompany)}`, null, tokB);
check("another user's search cannot reach A's clients", r.status === 200 && rows(r.data).length === 0, r.data);
r = await call('GET', `/clients/${clientS}`, null, tokB);
check("another user cannot open A's client page -> 404", r.status === 404, r);

r = await call('GET', '/clients?page=1&limit=1', null, tokA);
check('the clients list still paginates', r.status === 200 && rows(r.data).length === 1 && r.data?.limit === 1, r.data);
check('a client with no projects or invoices reads 0 and an empty owed list, not null', rows(r.data).every((c) => typeof c.projectCount === 'number' && Array.isArray(c.owed)), rows(r.data));

// --- PATCH null clears an optional field, and never a required one (3.12)
r = await call('POST', '/clients', { fullName: 'Nullable Nancy', phone: '+212 600 000', notes: 'temporary' }, tokA);
const clientN = r.data?.id;
check('create a client to clear fields on', r.status === 201 && r.data?.phone === '+212 600 000', r);
r = await call('PATCH', `/clients/${clientN}`, { phone: null }, tokA);
check('PATCH phone: null clears it', r.status === 200 && r.data?.phone === null, r.data);
r = await call('GET', `/clients/${clientN}`, null, tokA);
check('the cleared phone stays cleared', r.data?.phone === null && r.data?.notes === 'temporary', r.data);
r = await call('PATCH', `/clients/${clientN}`, { fullName: null }, tokA);
check('PATCH fullName: null -> 400, not 500', r.status === 400, r);
r = await call('GET', `/clients/${clientN}`, null, tokA);
check('the rejected PATCH changed nothing', r.data?.fullName === 'Nullable Nancy', r.data);
r = await call('PATCH', `/clients/${clientN}`, {}, tokA);
check('an empty PATCH leaves the client alone', r.status === 200 && r.data?.fullName === 'Nullable Nancy', r.data);
await call('DELETE', `/clients/${clientN}`, null, tokA);

// Clearing an invoice's project unlinks it and still checks ownership.
r = await call('POST', '/projects', { title: 'Unlink me', clientId: clientA }, tokA);
const projU = r.data?.id;
r = await call('POST', '/invoices', {
  clientId: clientA,
  projectId: projU,
  dueDate: '2026-12-31',
  items: [{ description: 'Work', quantity: 1, unitPrice: 10 }],
}, tokA);
const invU = r.data?.id;
check('create an invoice linked to a project', r.status === 201 && r.data?.projectId === projU, r);
r = await call('PATCH', `/invoices/${invU}`, { projectId: null, notes: null }, tokA);
check('PATCH projectId: null unlinks the invoice', r.status === 200 && r.data?.projectId === null, r.data);
r = await call('PATCH', `/invoices/${invU}`, { clientId: null }, tokA);
check('PATCH clientId: null -> 400, not 500', r.status === 400, r);
r = await call('PATCH', `/projects/${projU}`, { description: null, budget: null, startDate: null, endDate: null }, tokA);
check('PATCH clears a project description, budget and dates', r.status === 200 && r.data?.budget === null && r.data?.startDate === null, r.data);
r = await call('PATCH', `/projects/${projU}`, { title: null }, tokA);
check('PATCH title: null -> 400, not 500', r.status === 400, r);
r = await call('PATCH', `/projects/${projU}`, { status: null }, tokA);
check('PATCH status: null -> 400, not 500', r.status === 400, r);

// --- Fractional quantities (roadmap 5.3)
r = await call('POST', '/invoices', {
  clientId: clientA,
  dueDate: due,
  items: [
    { description: 'Design, hours', quantity: 1.5, unitPrice: 400 },
    { description: 'Rounding case', quantity: 0.15, unitPrice: 13.7 },
  ],
}, tokA);
const invF = r.data?.id;
check('an invoice takes a quantity of 1.5', r.status === 201, r);
check('1.5 x 400 + 0.15 x 13.70 totals 602.06 (2.055 rounds up)', r.data?.totalAmount === 602.06, r.data?.totalAmount);
r = await call('GET', `/invoices/${invF}`, null, tokA);
const fItems = r.data?.items ?? [];
check('quantity reads back as the number 1.5, not text', fItems.some((i) => i.quantity === 1.5 && typeof i.quantity === 'number'), fItems.map((i) => i.quantity));
check('each line total is rounded to the cent', fItems.some((i) => i.total === 600) && fItems.some((i) => i.total === 2.06), fItems.map((i) => i.total));
r = await call('PATCH', `/invoices/${invF}`, { items: [{ description: 'Design, hours', quantity: 2.25, unitPrice: 400 }] }, tokA);
check('editing the quantity to 2.25 makes the total 900', r.status === 200 && r.data?.totalAmount === 900, r.data?.totalAmount);
for (const [quantity, why] of [[1.234, 'more than 2 decimals'], [0, 'zero'], [-1, 'negative'], [100000000, 'beyond decimal(10,2)']]) {
  r = await call('POST', '/invoices', { clientId: clientA, dueDate: due, items: [{ description: 'Bad', quantity, unitPrice: 10 }] }, tokA);
  check(`a quantity of ${quantity} (${why}) -> 400`, r.status === 400, r);
}
r = await call('GET', `/invoices/${invU}`, null, tokA);
check('a whole-number quantity still reads as the number 1', r.data?.items?.[0]?.quantity === 1, r.data?.items);
await call('DELETE', `/invoices/${invF}`, null, tokA);

// --- Currencies (roadmap 5.4), as a fresh user so the setting moves nothing else
r = await call('POST', '/auth/register', { fullName: 'Cleo', email: `cleo${stamp}@test.com`, password: 'secret123' });
const tokC = r.data?.token;
check('register C', !!tokC, r);
r = await call('GET', '/auth/me', null, tokC);
check('a new account defaults to MAD', r.data?.currency === 'MAD', r.data);
for (const [bad, why] of [['XYZ', 'not a listed code'], ['eur', 'lower case'], [null, 'null']]) {
  r = await call('PATCH', '/users/me', { currency: bad }, tokC);
  check(`currency setting ${JSON.stringify(bad)} (${why}) -> 400`, r.status === 400, r);
}
r = await call('POST', '/clients', { fullName: 'Currency Client' }, tokC);
const clientC = r.data?.id;
r = await call('POST', '/projects', { title: 'Made in MAD', clientId: clientC, budget: 1000 }, tokC);
const projMad = r.data?.id;
check('a project starts in the account currency (MAD)', r.data?.currency === 'MAD', r.data);
const lineC = (unitPrice) => [{ description: 'Work', quantity: 1, unitPrice }];
r = await call('POST', '/invoices', { clientId: clientC, projectId: projMad, dueDate: due, status: 'sent', items: lineC(100) }, tokC);
const invOld = r.data?.id;
check('an invoice made now is in MAD', r.data?.currency === 'MAD', r.data);

r = await call('PATCH', '/users/me', { currency: 'EUR' }, tokC);
check('change the setting to EUR', r.status === 200 && r.data?.user?.currency === 'EUR', r);
r = await call('GET', '/auth/me', null, tokC);
check('/auth/me reads the new setting', r.data?.currency === 'EUR', r.data);
r = await call('GET', `/invoices/${invOld}`, null, tokC);
check('the old invoice is still in MAD after the change', r.data?.currency === 'MAD' && r.data?.totalAmount === 100, r.data);
r = await call('GET', `/projects/${projMad}`, null, tokC);
check('the old project is still in MAD', r.data?.currency === 'MAD', r.data);

r = await call('POST', '/invoices', { clientId: clientC, dueDate: due, status: 'sent', items: lineC(40) }, tokC);
const invEur = r.data?.id;
check('a new invoice without a project takes the setting (EUR)', r.data?.currency === 'EUR', r.data);
r = await call('POST', '/invoices', { clientId: clientC, projectId: projMad, dueDate: due, items: lineC(5) }, tokC);
check("a new invoice on a MAD project takes the project's MAD", r.data?.currency === 'MAD', r.data);
const invDraft = r.data?.id;
r = await call('POST', '/invoices', { clientId: clientC, projectId: projMad, currency: 'USD', dueDate: due, status: 'sent', items: lineC(30) }, tokC);
check('an invoice can name its own currency (USD on a MAD project)', r.data?.currency === 'USD', r.data);
r = await call('POST', '/projects', { title: 'Made in EUR', clientId: clientC }, tokC);
check('a new project takes the setting (EUR)', r.data?.currency === 'EUR', r.data);
r = await call('POST', '/projects', { title: 'Bad', clientId: clientC, currency: 'BTC' }, tokC);
check('a project in an unlisted currency -> 400', r.status === 400, r);
r = await call('POST', '/invoices', { clientId: clientC, currency: 'BTC', dueDate: due, items: lineC(1) }, tokC);
check('an invoice in an unlisted currency -> 400', r.status === 400, r);

r = await call('PATCH', `/invoices/${invDraft}`, { currency: 'GBP' }, tokC);
check("a draft's currency can change", r.status === 200 && r.data?.currency === 'GBP', r.data);
r = await call('PATCH', `/invoices/${invEur}`, { currency: 'USD' }, tokC);
check("a sent invoice's currency cannot change (400)", r.status === 400, r);
r = await call('PATCH', `/invoices/${invEur}`, { currency: 'EUR', notes: 'same currency' }, tokC);
check('a sent invoice saved with its own currency is fine', r.status === 200 && r.data?.currency === 'EUR', r);

r = await call('GET', '/dashboard', null, tokC);
const unpaidC = r.data?.unpaid ?? [];
check('dashboard unpaid is one amount per currency, never added',
  JSON.stringify(unpaidC) === JSON.stringify([{ currency: 'EUR', amount: 40 }, { currency: 'MAD', amount: 100 }, { currency: 'USD', amount: 30 }]), unpaidC);
check('dashboard revenue is an empty list with nothing paid', Array.isArray(r.data?.revenue) && r.data.revenue.length === 0, r.data?.revenue);
r = await call('PATCH', `/invoices/${invOld}`, { status: 'paid' }, tokC);
r = await call('GET', '/dashboard', null, tokC);
check('a paid MAD invoice shows as MAD revenue', JSON.stringify(r.data?.revenue) === JSON.stringify([{ currency: 'MAD', amount: 100 }]), r.data?.revenue);
r = await call('GET', '/clients', null, tokC);
const owedC = rows(r.data).find((c) => c.id === clientC)?.owed;
check('client "still owed" is per currency', JSON.stringify(owedC) === JSON.stringify([{ currency: 'EUR', amount: 40 }, { currency: 'USD', amount: 30 }]), owedC);
r = await call('GET', `/projects/${projMad}/summary`, null, tokC);
check('the budget bar counts only the project currency', r.data?.currency === 'MAD' && r.data?.invoiced === 100 && r.data?.paid === 100, r.data);
check('other currencies are listed beside the budget, not added',
  JSON.stringify(r.data?.otherCurrencies) === JSON.stringify([{ currency: 'USD', invoiced: 30, paid: 0 }]), r.data?.otherCurrencies);
r = await call('PATCH', `/projects/${projMad}`, { currency: null }, tokC);
check("a project's currency cannot be cleared (400)", r.status === 400, r);
await deleteClient(clientC, tokC);

// --- Cleanup cascade
r = await deleteClient(clientA, tokA);
check('delete client (its paid invoices marked unpaid first) -> 204', r.status === 204, r);
await deleteClient(clientS, tokA);
await deleteClient(clientT, tokA);
await deleteClient(clientSum, tokA);

const failed = results.filter((x) => !x.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) {
  console.log('FAILED:');
  failed.forEach((f) => console.log('  - ' + f.name));
  process.exit(1);
}
