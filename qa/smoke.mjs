// API smoke test: exercises every endpoint and the known risk scenarios.
// Usage: node smoke.mjs http://localhost:3001
const BASE = process.argv[2] ?? 'http://localhost:3001';
const results = [];
const stamp = Date.now();

async function call(method, path, body, token) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  const text = await res.text();
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

function check(name, cond, detail) {
  results.push({ name, pass: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  -> ' + String(JSON.stringify(detail)).slice(0, 220)}`);
}

const due = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);

// --- Root / health
let r = await call('GET', '/');
check('GET / responds 200 (health)', r.status === 200, r);

// --- Auth
const emailA = `alice${stamp}@test.com`;
r = await call('POST', '/auth/register', { fullName: 'Alice', email: emailA, password: 'secret123' });
check('register A', r.status === 201 && r.data.token, r);
const tokA = r.data.token;
r = await call('POST', '/auth/register', { fullName: 'Bob', email: `bob${stamp}@test.com`, password: 'secret123' });
const tokB = r.data.token;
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

// --- Clients
r = await call('POST', '/clients', { fullName: 'Acme Corp', email: 'acme@x.com', company: 'Acme' }, tokA);
check('create client', r.status === 201, r);
const clientA = r.data.id;
r = await call('POST', '/clients', { fullName: 'Bob Client' }, tokB);
const clientB = r.data.id;
r = await call('GET', '/clients', null, tokA);
check('list clients (only own)', r.status === 200 && r.data.length === 1, r);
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
r = await call('POST', '/projects', { title: 'Bob proj', clientId: clientB }, tokB);
const projB = r.data.id;

// --- Tasks
r = await call('POST', `/projects/${projA}/tasks`, { title: 'Design mockups' }, tokA);
check('create task without projectId in body (comes from URL)', r.status === 201, r);
let taskA = r.data?.id;
if (!taskA) {
  r = await call('POST', `/projects/${projA}/tasks`, { title: 'Design mockups', projectId: projA }, tokA);
  taskA = r.data?.id;
}
r = await call('GET', `/projects/${projA}/tasks`, null, tokA);
check('list tasks', r.status === 200 && r.data.length >= 1, r);
r = await call('GET', `/projects/${projB}/tasks/${taskA}`, null, tokA);
check('task not reachable through a different project URL', r.status === 404, r);
r = await call('PATCH', `/projects/${projA}/tasks/${taskA}`, { projectId: projB }, tokA);
check("cannot move task into another user's project", r.status !== 200, r);
r = await call('PATCH', `/projects/${projA}/tasks/${taskA}`, { status: 'done' }, tokA);
check('update task status', r.status === 200, r);

// --- Expenses
r = await call('POST', `/projects/${projA}/expenses`, { description: 'Hosting', amount: 25.5, date: '2026-12-02' }, tokA);
check('create expense without projectId in body', r.status === 201, r);
let expA = r.data?.id;
if (!expA) {
  r = await call('POST', `/projects/${projA}/expenses`, { description: 'Hosting', amount: 25.5, date: '2026-12-02', projectId: projA }, tokA);
  expA = r.data?.id;
}
r = await call('GET', `/projects/${projA}/expenses/${expA}`, null, tokA);
check('expense amount returned as number on read', typeof r.data?.amount === 'number', r.data?.amount);
r = await call('PATCH', `/projects/${projA}/expenses/${expA}`, { projectId: projB }, tokA);
check("cannot move expense into another user's project", r.status !== 200, r);

// --- Invoices
const inv = { clientId: clientA, projectId: projA, dueDate: due, items: [{ description: 'Dev', quantity: 3, unitPrice: 0.1 }, { description: 'Design', quantity: 1, unitPrice: 200 }] };
r = await call('POST', '/invoices', inv, tokA);
check('create invoice (A)', r.status === 201, r);
const invA = r.data?.id;
check('invoice total rounded to cents (200.30)', Number(r.data?.totalAmount) === 200.3, r.data?.totalAmount);
check('invoice returns items', Array.isArray(r.data?.items) && r.data.items.length === 2, r.data?.items);
r = await call('POST', '/invoices', { ...inv, clientId: clientB, projectId: projB }, tokB);
check("second user's first invoice works (no global number clash)", r.status === 201, r);
r = await call('POST', '/invoices', { ...inv, clientId: clientB, projectId: undefined }, tokA);
check("cannot invoice another user's client", r.status !== 201, r);
r = await call('POST', '/invoices', { ...inv, items: [] }, tokA);
check('invoice with no items rejected', r.status === 400, r);
r = await call('GET', '/invoices', null, tokA);
check('list invoices', r.status === 200, r);
r = await call('PATCH', `/invoices/${invA}`, { status: 'paid' }, tokA);
check('mark invoice paid', r.status === 200, r);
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
check('dashboard revenue is a number', typeof r.data?.totalRevenue === 'number', r.data);

// --- Cleanup cascade
r = await call('DELETE', `/clients/${clientA}`, null, tokA);
check('delete client -> 204', r.status === 204, r);

const failed = results.filter((x) => !x.pass).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
