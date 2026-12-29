/**
 * End-to-end check of the main flow against the running app.
 *
 * Prerequisites: the API on :3001 and the web app on :3000. Drives the Chrome
 * already installed on the machine (no `playwright install` download needed);
 * pass --channel=<name> to pick one, otherwise the first that launches wins.
 * Usage: node qa/flow-check.mjs [webUrl] [--headed] [--channel=chrome-dev]
 *
 * Screenshots land in qa/screenshots/. Phase 6 turns this into the full
 * Playwright suite (also at 390px); for now it is the 2.6 browser check.
 */
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// playwright lives in frontend/node_modules
const require = createRequire(new URL("../frontend/package.json", import.meta.url));
const { chromium } = require("playwright");

const WEB = process.argv.find((a) => a.startsWith("http")) ?? "http://localhost:3000";
const HEADED = process.argv.includes("--headed");
const SHOTS = join(dirname(fileURLToPath(import.meta.url)), "screenshots");
mkdirSync(SHOTS, { recursive: true });

// Roadmap 3.2 raised the global limit to 120/min per route and kept a strict
// limit on /auth/login and /auth/register. Only five steps go through the
// sign-in form — signing in, a wrong password, ?next=/projects (then signing
// out), ?next=https://example.com, and the 429 message — and the 429 one
// runs last, because proving the limit works means
// spending it. Everything else reuses the session saved after the first
// sign-in, so a run no longer queues up behind its own logins.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Where the API is, for the one session this suite mints directly. */
const API = process.argv.find((a) => a.startsWith("--api="))?.split("=")[1]
  ?? "http://localhost:3001";

/**
 * The server's sign-in limit, which the last step proves. Backend default is
 * 5; set AUTH_RATE_LIMIT on both the API and this run to use another number.
 */
const AUTH_LIMIT = (() => {
  const n = Number(process.env.AUTH_RATE_LIMIT);
  return Number.isInteger(n) && n > 0 ? n : 5;
})();

const stamp = Date.now();
const user = { name: "Flow Check", email: `flow${stamp}@example.com`, password: "flowpass1" };
const clientName = `Name Only ${stamp}`;
const projectTitle = `Flow Project ${stamp}`;
/** Filled in by the desktop steps, revisited by the phone steps. */
let projectPath = null;
let invoicePath = null;
/** The invoice built through the 4.7 editor, revisited by the edit steps. */
let editorInvoicePath = null;
let clientPath = null;

const results = [];
const consoleErrors = [];
let shot = 0;

/**
 * @param expected  console messages this step is meant to produce (a step that
 *                  deliberately triggers a 401 will log "Failed to load
 *                  resource ... 401"); anything else still fails the step.
 */
async function step(page, name, fn, { expected = null } = {}) {
  const before = consoleErrors.length;
  let detail = "";
  let pass = true;
  try {
    detail = (await fn()) ?? "";
  } catch (err) {
    pass = false;
    detail = String(err.message ?? err).split("\n")[0].slice(0, 160);
  }
  const newErrors = consoleErrors
    .slice(before)
    .filter((e) => !(expected && expected.test(e)));
  if (newErrors.length) {
    pass = false;
    detail = `${detail}${detail ? " | " : ""}console: ${newErrors[0].slice(0, 120)}`;
  }
  shot += 1;
  const file = join(SHOTS, `${String(shot).padStart(2, "0")}-${name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`);
  await page.screenshot({ path: file, fullPage: true }).catch(() => {});
  results.push({ name, pass, detail });
  console.log(`  ${pass ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
  return pass;
}

/** The react-hot-toast message, or "" if none appeared. */
async function toast(page) {
  try {
    const t = page.locator('[role="status"]').first();
    await t.waitFor({ state: "visible", timeout: 6000 });
    return (await t.innerText()).trim().replace(/\s+/g, " ");
  } catch {
    return "";
  }
}

/** Open a page, and fail loudly if the API turned the request away. */
async function openPage(page, url) {
  await page.goto(url, { waitUntil: "networkidle" });
  const toasts = page.locator('[role="status"]');
  if (await toasts.count()) {
    const text = (await toasts.first().innerText()).trim();
    // List routes allow 120/min and this suite never approaches that, so a
    // 429 here means something is wrong rather than something to wait out.
    if (/too many attempts/i.test(text)) {
      throw new Error(`${url} was rate limited: "${text}"`);
    }
  }
}

/**
 * Sign in through the form. Only the steps that are about signing in use
 * this; everything else restores the saved session instead.
 */
async function signIn(page, attempt = 0, to = /\/dashboard/) {
  await field(page, "Email").fill(user.email);
  await field(page, "Password").fill(user.password);

  // Watch for both outcomes from the moment of the click, so a failure is
  // explained by what the form said rather than by a bare URL timeout.
  const landed = page
    .waitForURL(to, { timeout: 15000 })
    .then(() => "landed", () => "timeout");
  const errored = formAlertLocator(page)
    .filter({ hasText: /\S/ })
    .waitFor({ state: "visible", timeout: 15000 })
    .then(() => "alert", () => "none");

  await page.getByRole("button", { name: /^sign in$/i }).click();
  const outcome = await Promise.race([landed, errored]);
  if (outcome === "landed") return;

  const msg = outcome === "alert" ? await formAlert(page) : "";
  // The suite spends the sign-in budget only in the last step, so being
  // throttled here means a previous run finished moments ago. Wait once, in
  // 5s steps rather than a flat minute, and say so.
  if (/too many attempts/i.test(msg) && attempt < 1) {
    // The only way a run starts throttled is that the previous run's last
    // step just spent the window proving the limit works. Raising
    // AUTH_RATE_LIMIT on the API removes this wait entirely.
    console.log(
      `      (a previous run's last step spent the ${AUTH_LIMIT}/min sign-in budget` +
        " proving the limit works; this is the only wait in the suite)",
    );
    process.stdout.write("      waiting for the window");
    await dismissToasts(page);
    for (let waited = 0; waited < 70000; waited += 5000) {
      await wait(5000);
      process.stdout.write(".");
      const probe = await fetch(`${API}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: `probe${Date.now()}@example.com`, password: "nope" }),
      }).catch(() => null);
      if (probe && probe.status !== 429) break;
    }
    console.log(" clear)");
    await page.goto(page.url(), { waitUntil: "networkidle" });
    return signIn(page, attempt + 1, to);
  }
  // Not rate limited: let the URL wait report the real failure.
  if (await landed === "timeout") {
    throw new Error(`sign-in stayed on ${new URL(page.url()).pathname}${msg ? ` — form said: "${msg}"` : ""}`);
  }
}

/**
 * The signed-in session, saved once and restored by every step that needs to
 * be signed in but is not testing signing in.
 *
 * Playwright's storageState is both halves of this app's session: the `token`
 * cookie that proxy.ts reads, and the localStorage the client reads.
 */
let savedSession = null;

async function saveSession(context) {
  savedSession = await context.storageState();
  return savedSession;
}

/**
 * Put the saved session back, without touching /auth/login. Cookies go on the
 * context; localStorage has to be written from a page on the origin, so this
 * loads /login first — which is still a plain page while no cookie is set.
 */
async function restoreSession(context, page) {
  if (!savedSession) throw new Error("no session was saved to restore");
  await page.goto(`${WEB}/login`, { waitUntil: "domcontentloaded" });
  const origin = savedSession.origins?.[0];
  if (origin?.localStorage?.length) {
    await page.evaluate((items) => {
      for (const { name, value } of items) localStorage.setItem(name, value);
    }, origin.localStorage);
  }
  await context.addCookies(savedSession.cookies);
}

/**
 * A second signed-in account without going near the sign-in form.
 *
 * POST /auth/register answers with a token, so a test that only needs to *be*
 * somebody else can register and use that token directly. /auth/register has
 * its own counter, so this costs nothing on the sign-in one.
 */
async function registerSession(context, page, account) {
  const res = await fetch(`${API}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(account),
  });
  if (!res.ok) {
    throw new Error(`register ${account.email} answered ${res.status}`);
  }
  const { token, user: who } = await res.json();
  if (!token) throw new Error("register returned no token");

  await page.goto(`${WEB}/login`, { waitUntil: "domcontentloaded" });
  await page.evaluate(
    ([t, u]) => {
      localStorage.setItem("token", t);
      localStorage.setItem("user", JSON.stringify(u));
    },
    [token, who ?? { email: account.email, fullName: account.fullName }],
  );
  await context.addCookies([{ name: "token", value: token, url: WEB }]);
  return token;
}

async function tokenCookie(context) {
  const cookies = await context.cookies();
  return cookies.find((c) => c.name === "token") ?? null;
}

async function dismissToasts(page) {
  await page.evaluate(() => {
    document.querySelectorAll('[role="status"]').forEach((n) => n.remove());
  }).catch(() => {});
}

/**
 * The sign-in and register forms' own error box (roadmap 4.9). Scoped to the
 * form: Next's route announcer is a role="alert" too, in a shadow root that
 * Playwright locators reach into.
 */
function formAlertLocator(page) {
  return page.locator('form [role="alert"]');
}

/** The form's error text once there is some, or "" if none came. */
async function formAlert(page, timeout = 6000) {
  const box = formAlertLocator(page);
  try {
    await box.filter({ hasText: /\S/ }).waitFor({ state: "visible", timeout });
    return (await box.innerText()).trim().replace(/\s+/g, " ");
  } catch {
    return "";
  }
}

/**
 * An auth form's input by its label. A required label reads "Email *", so an
 * exact match finds nothing; match the start instead — which also keeps
 * "Password" from meaning the "Show password" button.
 */
function field(page, label) {
  return page.getByLabel(new RegExp(`^${label}\\b`));
}

/** Signed out for real: no cookie for proxy.ts, nothing in localStorage. */
async function signOutHard(context, page) {
  await context.clearCookies();
  await page.goto(`${WEB}/login`, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.clear());
}

/**
 * The client side panel (roadmap 4.4), once it is on screen.
 *
 * It is a dialog, and so is the delete confirmation, so pick the one holding
 * the form rather than "the first dialog".
 */
async function clientPanel(page) {
  const panel = page
    .getByRole("dialog")
    .filter({ has: page.getByLabel("Full name *", { exact: true }) })
    .first();
  await panel.waitFor({ state: "visible", timeout: 10000 });
  return panel;
}

/** Add a client through the side panel. Returns the toast it showed. */
async function addClient(page, fields) {
  await page.getByRole("button", { name: "Add client", exact: true }).click();
  const panel = await clientPanel(page);
  for (const [label, value] of Object.entries(fields)) {
    await panel.getByLabel(label, { exact: true }).fill(value);
  }
  await panel.getByRole("button", { name: "Add client", exact: true }).click();
  return await toast(page);
}

/**
 * The "Log expense" button on the project page.
 *
 * The panel's submit carries the same name, deliberately — the button you
 * press and the thing it does should read the same — so the trigger is the
 * one that comes first.
 */
const logExpenseButton = (p) =>
  p.getByRole("button", { name: /^Log expense$/ }).first();

/**
 * The "New invoice" link in the page header.
 *
 * The empty state offers one too, by the same name and deliberately so, and
 * both are on screen when an account has no invoices yet. The header's comes
 * first in the DOM.
 */
const newInvoiceLink = (p) => p.getByRole("link", { name: /^New invoice$/ }).first();

/**
 * The "New project" button in the page header.
 *
 * The empty state offers one too, by the same name and deliberately so, and
 * both are on screen when a new account has no projects yet. The header's
 * comes first in the DOM.
 */
const newProjectButton = (p) =>
  p.getByRole("button", { name: /^New project$/ }).first();

/**
 * The signed-in user's token, out of the session saved after the one real
 * sign-in. Steps that need a fixture rather than a journey use it to build
 * one straight against the API.
 */
function sessionToken() {
  const item = savedSession?.origins?.[0]?.localStorage?.find(
    (i) => i.name === "token",
  );
  if (!item) throw new Error("no token in the saved session");
  return item.value;
}

async function apiGet(path) {
  const res = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${sessionToken()}` },
  });
  if (!res.ok) {
    throw new Error(`GET ${path} answered ${res.status}: ${await res.text()}`);
  }
  return res.json();
}

async function apiPost(path, body) {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${sessionToken()}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`POST ${path} answered ${res.status}: ${await res.text()}`);
  }
  return res.json();
}

// ----------------------------------------------------------------- 4.7
// The invoice editor is a page of its own now (/invoices/new and
// /invoices/[id]/edit), so every step that used to open a modal over the
// list drives it through these.

/** Pick an option that may still be loading (the project list waits on the client). */
async function chooseOption(select, label) {
  await select.waitFor({ state: "visible", timeout: 10000 });
  await select
    .locator("option", { hasText: label })
    .first()
    .waitFor({ state: "attached", timeout: 10000 });
  await select.selectOption({ label });
}

/** Type a set of lines into the editor, adding rows as it goes. */
async function fillInvoiceLines(page, lines) {
  for (const [i, line] of lines.entries()) {
    if (i > 0) {
      await page.getByRole("button", { name: "Add line", exact: true }).click();
    }
    const n = i + 1;
    await page.getByLabel(`Description, line ${n} *`, { exact: true }).fill(line.description);
    await page.getByLabel(`Quantity, line ${n} *`, { exact: true }).fill(String(line.quantity));
    // The label names the invoice's currency (5.4): "Unit price (EUR), line 1 *".
    await page
      .getByLabel(new RegExp(`^Unit price \\([A-Z]{3}\\), line ${n} \\*$`))
      .fill(String(line.unitPrice));
  }
}

/** The running total under the lines, as the editor writes it. */
const liveTotal = (page) => page.locator("output").first().innerText();

/**
 * The Paid stamps actually drawn on the invoice document, as their
 * transforms. There are two in the markup — the angled one beside the total
 * from `sm` up, and the phone's under the notes — and exactly one of them
 * is ever on screen. Scoped to the document, so the status pill in the page
 * header (also the word "Paid") is not mistaken for a stamp.
 */
function stampsOn(page) {
  return page
    .locator("article")
    .getByText("Paid", { exact: true })
    .evaluateAll((els) =>
      els
        .filter((el) => el.getBoundingClientRect().height > 0)
        // Tailwind v4 writes `rotate: -12deg`, the standalone property, so
        // `transform` is still "none" on a rotated element.
        .map((el) => {
          const s = getComputedStyle(el);
          return s.rotate !== "none" ? s.rotate : s.transform;
        }),
    );
}

/** The invoice number on an invoice page, once it has loaded. */
async function invoiceNumberOn(page) {
  const heading = page.getByRole("heading", { level: 1 });
  await heading.waitFor({ state: "visible", timeout: 10000 });
  return (await heading.innerText()).trim();
}

/**
 * Fill in the whole editor and save it. Returns where it landed and the
 * number the invoice was given, because saving goes to the invoice page.
 */
async function createInvoice(page, { client, project, dueDate, lines, send = false }) {
  await openPage(page, `${WEB}/invoices/new`);
  await dismissToasts(page);
  await chooseOption(page.getByLabel("Client *", { exact: true }), client);
  if (project) {
    await chooseOption(page.getByLabel("Project", { exact: true }), project);
  }
  if (dueDate) {
    await page.getByLabel("Due date *", { exact: true }).fill(dueDate);
  }
  await fillInvoiceLines(page, lines);
  await page
    .getByRole("button", { name: send ? "Save and mark as sent" : "Save draft", exact: true })
    .click();
  await page.waitForURL(/\/invoices\/[0-9a-f-]{36}$/, { timeout: 15000 });
  const number = await invoiceNumberOn(page);
  return { path: new URL(page.url()).pathname, number };
}

/**
 * Leave the editor through Cancel, answering the unsaved-changes dialog if
 * the step typed anything. Both buttons are called Cancel — the editor's
 * comes first in the DOM, the dialog's is inside the dialog.
 */
async function leaveEditor(page) {
  await page.getByRole("button", { name: /^Cancel$/ }).first().click();
  const dialog = page.getByRole("dialog");
  if (await dialog.count()) {
    await dialog.getByRole("button", { name: /^Leave without saving$/ }).click();
  }
  await page.waitForURL(
    (url) => !/^\/invoices\/(new|[0-9a-f-]{36}\/edit)$/.test(url.pathname),
    { timeout: 10000 },
  );
}

/** A row in the clients ledger, by the name it shows. */
const clientRowFor = (page, name) =>
  page.locator('a[href^="/clients/"]', { hasText: name }).first();

/** Search the ledger for a client and open their page. */
async function openClientPage(page, name) {
  await openPage(page, `${WEB}/clients`);
  await dismissToasts(page);
  await page.getByLabel("Search clients").fill(name);
  const row = clientRowFor(page, name);
  await row.waitFor({ state: "visible", timeout: 10000 });
  await row.click();
  await page.waitForURL(/\/clients\/[0-9a-f-]{36}$/, { timeout: 10000 });
  // The URL changes before the fetches land: wait for the page proper, or
  // every assertion below reads the loading spinner.
  await page
    .getByRole("heading", { name: "Contact", exact: true })
    .waitFor({ state: "visible", timeout: 10000 });
  return new URL(page.url()).pathname;
}

// Use the browser already on this machine instead of Playwright's download.
// Stable Chrome is `chrome`; this Mac has Chrome Dev, which is `chrome-dev`.
const asked = process.argv.find((a) => a.startsWith("--channel="))?.split("=")[1];
const channels = asked ? [asked] : ["chrome", "chrome-dev", "chrome-beta", "chrome-canary", "msedge"];
let browser = null;
let channelUsed = null;
const launchErrors = [];
for (const channel of channels) {
  try {
    browser = await chromium.launch({ channel, headless: !HEADED });
    channelUsed = channel;
    break;
  } catch (err) {
    launchErrors.push(`${channel}: ${String(err.message ?? err).split("\n")[0]}`);
  }
}
if (!browser) {
  try {
    browser = await chromium.launch({ headless: !HEADED });
    channelUsed = "bundled chromium";
  } catch (err) {
    launchErrors.push(`bundled: ${String(err.message ?? err).split("\n")[0]}`);
    console.error("Could not launch a browser:\n  " + launchErrors.join("\n  "));
    process.exit(2);
  }
}
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

page.on("console", (msg) => {
  if (msg.type() === "error") consoleErrors.push(msg.text());
});
page.on("pageerror", (err) => consoleErrors.push(String(err.message ?? err)));

console.log(`\nflow-check against ${WEB} (1440x900, browser: ${channelUsed})\n`);

// ---------------------------------------------------------------- 4.9
// Sign in and register. Nothing in this block before "sign in" signs in, so
// it costs nothing on the 5/min sign-in budget; the whole suite still goes
// through the form only four times before the last step (sign in, a wrong
// password, ?next=/projects, ?next=https://example.com).

/** Request counter for the register form: a rule it checks must not reach the API. */
function countRequests(page, pattern) {
  const seen = [];
  const onRequest = (req) => { if (pattern.test(req.url())) seen.push(req.url()); };
  page.on("request", onRequest);
  return { seen, stop: () => page.off("request", onRequest) };
}

/** The error text that a field's aria-describedby points at, or "". */
async function fieldError(page, label) {
  return field(page, label).evaluate((el) => {
    const ids = (el.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
    const texts = ids.map((id) => document.getElementById(id)?.textContent ?? "");
    return el.getAttribute("aria-invalid") === "true" ? texts.join(" ").trim() : "";
  });
}

await step(page, "register checks the RegisterDto rules before sending", async () => {
  await page.goto(`${WEB}/register`, { waitUntil: "networkidle" });
  const calls = countRequests(page, /\/auth\/register/);
  try {
    // Every field broken at once: empty name, an address with no domain, a
    // 7-character password — one short of @MinLength(8).
    await field(page, "Full name").fill("   ");
    await field(page, "Email").fill("salma@atlas");
    await field(page, "Password").fill("short12");
    await page.getByRole("button", { name: /^create account$/i }).click();
    await page.waitForTimeout(400);

    const name = await fieldError(page, "Full name");
    const email = await fieldError(page, "Email");
    const password = await fieldError(page, "Password");
    if (!/enter your name/i.test(name)) throw new Error(`name said "${name}"`);
    if (!/email address like/i.test(email)) throw new Error(`email said "${email}"`);
    if (!/at least 8 characters/i.test(password)) throw new Error(`password said "${password}"`);
    const focused = await page.evaluate(() => document.activeElement?.getAttribute("autocomplete"));
    if (focused !== "name") throw new Error(`focus went to ${focused}, not the first broken field`);

    // @MaxLength on both ends: 121 name characters and a 73-character password.
    await field(page, "Full name").fill("x".repeat(121));
    await field(page, "Password").fill("p".repeat(73));
    const longName = await fieldError(page, "Full name");
    const longPassword = await fieldError(page, "Password");
    if (!/120 characters or fewer/.test(longName)) throw new Error(`121-char name said "${longName}"`);
    if (!/72 characters or fewer/.test(longPassword)) throw new Error(`73-char password said "${longPassword}"`);

    // Fixing a field takes its message away as you type.
    await field(page, "Full name").fill("Salma");
    if (await fieldError(page, "Full name")) throw new Error("the name error stayed after fixing it");

    if (calls.seen.length) throw new Error(`${calls.seen.length} request(s) reached /auth/register`);
    if (await formAlert(page, 300)) throw new Error("a broken rule went to the form alert, not its field");
    return `name "${name}", email "${email}", password "${password}", max lengths too; 0 requests sent`;
  } finally {
    calls.stop();
  }
});

await step(page, "register a new account", async () => {
  await page.goto(`${WEB}/register`, { waitUntil: "networkidle" });
  await field(page, "Full name").fill(user.name);
  await field(page, "Email").fill(user.email);
  await field(page, "Password").fill(user.password);
  const button = page.getByRole("button", { name: /^create account$/i });
  await button.click();
  const msg = await toast(page);
  await page.waitForURL(/\/login/, { timeout: 15000 });
  return `toast: "${msg || "(none)"}"`;
});
await dismissToasts(page);

await step(page, "a taken email says so, with a Sign in link that works", async () => {
  await page.goto(`${WEB}/register?next=%2Fprojects`, { waitUntil: "networkidle" });
  await field(page, "Full name").fill(user.name);
  await field(page, "Email").fill(user.email.toUpperCase());
  await field(page, "Password").fill(user.password);
  const button = page.getByRole("button", { name: /create account|creating account/i });
  await button.click();

  const msg = await formAlert(page);
  if (msg !== "An account with this email already exists. Sign in") {
    throw new Error(`the alert said "${msg || "(none)"}"`);
  }
  if (!(await button.isEnabled())) throw new Error("the button stayed disabled after the 409");
  const link = formAlertLocator(page).getByRole("link", { name: "Sign in" });
  await link.click();
  await page.waitForURL(/\/login\?next=%2Fprojects$/, { timeout: 10000 });
  const heading = await page.getByRole("heading", { level: 1 }).innerText();
  if (heading !== "Sign in") throw new Error(`the link opened "${heading}"`);
  return `role="alert": "${msg}" -> ${new URL(page.url()).pathname}${new URL(page.url()).search}, ?next kept`;
}, { expected: /Failed to load resource.*409/i });

await step(page, "Show password is a toggle button that reveals and hides", async () => {
  await page.goto(`${WEB}/login`, { waitUntil: "networkidle" });
  const input = field(page, "Password");
  const toggle = page.getByRole("button", { name: "Show password" });
  await input.fill("secret-123");

  const before = { type: await input.getAttribute("type"), pressed: await toggle.getAttribute("aria-pressed") };
  if (before.type !== "password" || before.pressed !== "false") throw new Error(`starts as ${JSON.stringify(before)}`);
  if ((await toggle.getAttribute("type")) !== "button") throw new Error("the toggle would submit the form");

  await toggle.click();
  const on = { type: await input.getAttribute("type"), pressed: await toggle.getAttribute("aria-pressed") };
  if (on.type !== "text" || on.pressed !== "true") throw new Error(`after one press: ${JSON.stringify(on)}`);
  if ((await input.inputValue()) !== "secret-123") throw new Error("the value was lost");
  if (new URL(page.url()).pathname !== "/login" || (await formAlert(page, 300))) throw new Error("pressing it submitted the form");

  // And from the keyboard, like any button.
  await toggle.focus();
  await page.keyboard.press("Space");
  const off = { type: await input.getAttribute("type"), pressed: await toggle.getAttribute("aria-pressed") };
  if (off.type !== "password" || off.pressed !== "false") throw new Error(`after a second press: ${JSON.stringify(off)}`);

  const autocomplete = await page.evaluate(() =>
    [...document.querySelectorAll("form input")].map((i) => `${i.type}:${i.autocomplete}`).join(", "));
  if (autocomplete !== "email:email, password:current-password") throw new Error(`sign-in fields: ${autocomplete}`);
  await page.goto(`${WEB}/register`, { waitUntil: "networkidle" });
  const reg = await page.evaluate(() =>
    [...document.querySelectorAll("form input")].map((i) => `${i.type}:${i.autocomplete}`).join(", "));
  if (reg !== "text:name, email:email, password:new-password") throw new Error(`register fields: ${reg}`);
  return `password/false -> text/true -> password/false (click, then Space); ${autocomplete}; ${reg}`;
});

await step(page, "sign in and register fit 1440 and 390, the Logo links home", async () => {
  const report = [];
  for (const [name, path] of [["login", "/login"], ["register", "/register"]]) {
    for (const [size, viewport] of [["desktop", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]]) {
      await page.setViewportSize(viewport);
      await page.goto(`${WEB}${path}`, { waitUntil: "networkidle" });
      // The longest the card gets: every field showing its message.
      if (size === "mobile") {
        await page.getByRole("button", { name: /^(sign in|create account)$/i }).click();
        await page.waitForTimeout(200);
      }
      const fit = await page.evaluate(() => {
        const card = document.querySelector("main section").getBoundingClientRect();
        return {
          scroll: document.documentElement.scrollWidth,
          inner: window.innerWidth,
          left: Math.round(card.left),
          width: Math.round(card.width),
        };
      });
      if (fit.scroll > fit.inner) throw new Error(`${path} at ${fit.inner}px is ${fit.scroll}px wide`);
      if (size === "mobile" && (fit.left !== 16 || fit.width !== 358)) {
        throw new Error(`${path} card at 390px: left ${fit.left}, width ${fit.width} (want 16, 358)`);
      }
      const toggle = await page.getByRole("button", { name: "Show password" }).boundingBox();
      if (toggle.height < 44 || toggle.width < 44) throw new Error(`the toggle is ${toggle.width}x${toggle.height}`);
      await page.screenshot({ path: join(SHOTS, `auth-${name}-${size}.png`), fullPage: true });
      report.push(`${name} ${fit.inner}px: card ${fit.width}px`);
    }
    const logo = page.getByRole("link", { name: "Freelance Manager" });
    if ((await logo.getAttribute("href")) !== "/") throw new Error(`the Logo links to ${await logo.getAttribute("href")}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  return report.join(", ") + "; 4 screenshots";
});

await step(page, "sign in", async () => {
  await page.goto(`${WEB}/login`, { waitUntil: "networkidle" });
  const button = page.getByRole("button", { name: /^sign in$/i });
  // The button says what is happening and cannot be pressed twice: hold the
  // answer back long enough to read it.
  await page.route("**/auth/login", async (route) => {
    await wait(600);
    await route.continue();
  });
  await field(page, "Email").fill(user.email);
  await field(page, "Password").fill(user.password);
  await button.click();
  const busy = page.getByRole("button", { name: "Signing in…" });
  await busy.waitFor({ timeout: 2000 });
  if (!(await busy.isDisabled())) throw new Error('"Signing in…" can still be pressed');
  await page.waitForURL(/\/dashboard/, { timeout: 15000 });
  await page.unroute("**/auth/login");

  // Every later step that just needs to be signed in restores this instead
  // of going through the form again.
  const saved = await saveSession(context);
  const cookie = saved.cookies.find((c) => c.name === "token");
  if (!cookie?.value) throw new Error("signed in but no token cookie to save");

  // Signed in, the forms have nothing to offer: both go to the dashboard.
  for (const path of ["/login", "/register", "/login?next=%2Fprojects"]) {
    await page.goto(`${WEB}${path}`, { waitUntil: "domcontentloaded" });
    if (new URL(page.url()).pathname !== "/dashboard") {
      throw new Error(`signed in, ${path} went to ${new URL(page.url()).pathname}`);
    }
  }
  return '"Signing in…" disabled while waiting, landed on /dashboard; signed in, /login and /register go there too';
}, { expected: /Failed to load resource.*429/i });
await dismissToasts(page);

// ---------------------------------------------------------------- 3.1
// The other steps that go through the sign-in form run here, early: each
// spends one attempt, and the last step of the suite needs a clear window to
// prove the limit. Everything between them and it restores the saved session
// instead of signing in again.

await step(page, "wrong password shows an error without reloading", async () => {
  // proxy.ts sends a signed-in visitor away from /login, so start from a
  // clean slate; the saved session is restored once these steps are done.
  await signOutHard(context, page);
  await page.goto(`${WEB}/login`, { waitUntil: "networkidle" });
  // If the page reloads, this marker disappears.
  await page.evaluate(() => { window.__noReload = true; });

  await field(page, "Email").fill(user.email);
  await field(page, "Password").fill("definitely-wrong");
  await page.getByRole("button", { name: /^sign in$/i }).click();

  const msg = await formAlert(page);
  if (!/invalid|password|too many/i.test(msg)) throw new Error(`unexpected alert: "${msg || "(none)"}"`);
  if (await page.locator('[role="status"]').count()) throw new Error("the error was also shown as a toast");
  const survived = await page.evaluate(() => window.__noReload === true);
  if (!survived) throw new Error("the page reloaded instead of showing the error");
  if (new URL(page.url()).pathname !== "/login") throw new Error(`navigated to ${new URL(page.url()).pathname}`);
  if (!(await page.getByRole("button", { name: /^sign in$/i }).isEnabled())) throw new Error("the button stayed disabled");
  return `role="alert": "${msg}" — still on /login, no reload, no toast`;
}, { expected: /Failed to load resource.*401/i });
await dismissToasts(page);

await step(page, "signed out, /projects asks for a sign-in and then lands on /projects; Sign out clears the cookie", async () => {
  await page.goto(`${WEB}/projects?status=active`, { waitUntil: "networkidle" });
  const sent = new URL(page.url());
  if (sent.pathname !== "/login" || sent.searchParams.get("next") !== "/projects?status=active") {
    throw new Error(`/projects?status=active went to ${sent.pathname}${sent.search}`);
  }
  await signIn(page, 0, /\/projects\?status=active$/);
  const signedIn = await tokenCookie(context);
  if (!signedIn?.value) throw new Error("no token cookie after signing in");

  await page.getByRole("button", { name: /^Sign out$/ }).click();
  await page.waitForURL(/\/login/, { timeout: 10000 });
  await page.waitForTimeout(1000); // a stale cookie would bounce us back here
  if (new URL(page.url()).pathname !== "/login") throw new Error(`bounced to ${new URL(page.url()).pathname}`);
  const after = await tokenCookie(context);
  if (after && after.value) throw new Error(`token cookie survived sign-out: "${after.value}"`);
  return `/projects?status=active -> ${sent.pathname}${sent.search} -> signed in -> /projects?status=active -> Sign out -> /login, cookie gone`;
}, { expected: /Failed to load resource.*429/i });
await dismissToasts(page);

await step(page, "?next= only ever leads inside the app", async () => {
  // The form's own links carry the checked value, so each hostile next can be
  // judged without spending a sign-in: a rejected one leaves them bare.
  const hostile = [
    "https://example.com",
    "//example.com",
    "/\\example.com",
    "javascript:alert(1)",
    "/login",
  ];
  for (const next of hostile) {
    await page.goto(`${WEB}/login?next=${encodeURIComponent(next)}`, { waitUntil: "networkidle" });
    const href = await page.getByRole("link", { name: "Create an account" }).getAttribute("href");
    if (href !== "/register") throw new Error(`next=${next} was kept: the link reads ${href}`);
  }

  // And one real sign-in with the classic case, which must land on the dashboard.
  await page.goto(`${WEB}/login?next=${encodeURIComponent("https://example.com")}`, { waitUntil: "networkidle" });
  await signIn(page, 0, (url) => url.pathname === "/dashboard" || url.hostname === "example.com");
  const landed = new URL(page.url());
  if (landed.origin !== new URL(WEB).origin || landed.pathname !== "/dashboard") {
    throw new Error(`?next=https://example.com landed on ${landed.href}`);
  }
  await signOutHard(context, page);
  return `${hostile.length} hostile values dropped; https://example.com -> ${landed.pathname}`;
}, { expected: /Failed to load resource.*429/i });
await dismissToasts(page);

await step(page, "the saved session signs you back in without the form", async () => {
  await restoreSession(context, page);
  await openPage(page, `${WEB}/dashboard`);
  await dismissToasts(page);
  if (!/\/dashboard/.test(page.url())) {
    throw new Error(`the restored session landed on ${new URL(page.url()).pathname}`);
  }
  const cookie = await tokenCookie(context);
  if (!cookie?.value) throw new Error("no token cookie after restoring");
  return "cookie and localStorage put back, /dashboard loads, no /auth/login call";
}, { expected: /Failed to load resource.*401/i });
await dismissToasts(page);

await step(page, "add a client with only a name", async () => {
  await openPage(page, `${WEB}/clients`);
  const msg = await addClient(page, { "Full name *": clientName });
  if (!/added/i.test(msg)) throw new Error(`unexpected toast: "${msg || "(none)"}"`);
  await clientRowFor(page, clientName).waitFor({ state: "visible", timeout: 10000 });
  return `toast: "${msg}" — row visible, no email sent`;
});
await dismissToasts(page);

await step(page, "create a project for that client", async () => {
  await openPage(page, `${WEB}/projects`);
  await newProjectButton(page).click();
  await page.getByPlaceholder("Website redesign").fill(projectTitle);
  await page.locator("select").first().selectOption({ label: clientName });
  await page.getByRole("button", { name: /^Create project$/ }).click();
  const msg = await toast(page);
  if (!/created/i.test(msg)) throw new Error(`unexpected toast: "${msg || "(none)"}"`);
  return `toast: "${msg}" — no budget or dates sent`;
});
await dismissToasts(page);

await step(page, "open the project page", async () => {
  await page.getByText(projectTitle).first().click();
  await page.waitForURL(/\/projects\/[0-9a-f-]{36}/, { timeout: 15000 });
  await page.getByRole("heading", { name: "Tasks", exact: true }).waitFor({ timeout: 10000 });
  projectPath = new URL(page.url()).pathname;
  return `url: ${projectPath}`;
});
await dismissToasts(page);

await step(page, "add a task (no projectId in the body)", async () => {
  // The inline box has no toast on purpose: the row appearing is the
  // feedback, and one toast per task would bury the screen when adding
  // several in a row.
  const box = page.getByLabel("New task", { exact: true });
  await box.fill("Design the homepage");
  await page.getByRole("button", { name: /^Add task$/ }).click();
  await page.getByText("Design the homepage", { exact: true }).waitFor({ timeout: 10000 });
  if ((await box.inputValue()) !== "") throw new Error("the box kept the text");
  const noise = await page.locator('[role="status"]').count();
  if (noise) throw new Error(`the inline add toasted: "${await toast(page)}"`);
  return "row appears, box clears, no toast";
});
await dismissToasts(page);

await step(page, "create 20 tasks in a row", async () => {
  // Roadmap 3.2's own check. At 10 requests/min per route this failed around
  // the 9th task with "Failed to save task"; the limit is now 120/min.
  const started = Date.now();
  for (let i = 1; i <= 20; i += 1) {
    const box = page.getByLabel("New task", { exact: true });
    await box.fill(`Bulk task ${i}`);
    await box.press("Enter");
    // The box empties when the task lands, which is the signal that it did.
    await box.waitFor({ state: "visible" });
    try {
      await page.waitForFunction(
        () => {
          const el = document.querySelector('input[aria-label="New task"]');
          return el instanceof HTMLInputElement && el.value === "";
        },
        undefined,
        { timeout: 10000 },
      );
    } catch {
      const msg = await toast(page);
      throw new Error(`task ${i} of 20 failed: "${msg || "(none)"}"`);
    }
    await dismissToasts(page);
  }
  // 20 here plus the one from the previous step.
  await page.getByText("21 of 21 done", { exact: true }).or(
    page.getByText(/\b\d+ of 21 done\b/),
  ).first().waitFor({ timeout: 10000 });
  return `20 tasks in ${Math.round((Date.now() - started) / 1000)}s, all added, no 429`;
});
await dismissToasts(page);

await step(page, "add an expense of 25.5 and check it reads 25.50 MAD", async () => {
  await logExpenseButton(page).click();
  const panel = page.getByRole("dialog").first();
  await panel.waitFor({ state: "visible", timeout: 10000 });
  await panel.getByLabel("Description *", { exact: true }).fill("Hosting");
  await panel.getByLabel("Amount (MAD) *", { exact: true }).fill("25.5");
  await panel.getByLabel("Date *", { exact: true }).fill("2026-12-01");
  await panel.getByRole("button", { name: /^Log expense$/ }).click();
  const msg = await toast(page);
  if (!/added/i.test(msg)) throw new Error(`unexpected toast: "${msg || "(none)"}"`);
  await dismissToasts(page);
  // Since 4.6 the expenses are a list in their own section, not a table.
  const shown = await page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Expenses", exact: true }) })
    .innerText();
  if (!shown.includes("25.50 MAD")) {
    throw new Error(`expected "25.50 MAD" in the expenses, got: ${shown.replace(/\s+/g, " ").slice(0, 160)}`);
  }
  return `toast: "${msg}" — displays 25.50 MAD`;
});
await dismissToasts(page);

await step(page, "filter projects by a status tab", async () => {
  await openPage(page, `${WEB}/projects`);
  await page.getByRole("tab", { name: /^Pending/ }).click();
  await page.waitForTimeout(1500);
  const errToast = await page.locator('[role="status"]').count();
  if (errToast) {
    const text = await page.locator('[role="status"]').first().innerText();
    if (/fail|error|exist/i.test(text)) throw new Error(`filter failed: "${text.trim()}"`);
  }
  const body = await page.locator("body").innerText();
  if (!body.includes(projectTitle)) throw new Error("the new pending project is missing from the Pending tab");
  return "Pending tab lists the project, no 'status should not exist'";
});
await dismissToasts(page);

await step(page, "create an invoice for the project", async () => {
  // The editor is a page since 4.7: New invoice on the list is a link to
  // /invoices/new, and saving lands on the invoice itself.
  await openPage(page, `${WEB}/invoices`);
  await dismissToasts(page);
  await newInvoiceLink(page).click();
  await page.waitForURL(/\/invoices\/new$/, { timeout: 10000 });
  await chooseOption(page.getByLabel("Client *", { exact: true }), clientName);
  await chooseOption(page.getByLabel("Project", { exact: true }), projectTitle);
  await page.getByLabel("Due date *", { exact: true }).fill("2026-12-31");
  await fillInvoiceLines(page, [
    { description: "Design work", quantity: 2, unitPrice: "25.5" },
  ]);
  const live = (await liveTotal(page)).trim();
  if (live !== "51.00 MAD") throw new Error(`the live total reads "${live}"`);
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await page.waitForURL(/\/invoices\/[0-9a-f-]{36}$/, { timeout: 15000 });
  invoicePath = new URL(page.url()).pathname;
  const number = await invoiceNumberOn(page);
  const text = await page.evaluate(() => document.body.innerText);
  if (!text.includes("51.00 MAD")) {
    throw new Error(`the saved invoice does not show 51.00 MAD: ${text.replace(/\s+/g, " ").slice(0, 160)}`);
  }
  return `${number} saved from /invoices/new — live total ${live}, invoice page agrees`;
});

// ---------------------------------------------------------------- 3.6
// An invoice can be moved draft -> sent -> paid from its own page, and the
// money lands on the dashboard.

/**
 * The money on the dashboard's paid-invoice card, as a number.
 *
 * The card is labelled "Revenue" today; the design canvas calls it "Earned
 * this year" and step 4.3 renames it, so match either and don't make this
 * step fail over a word.
 */
async function earnedTotal(page) {
  await openPage(page, `${WEB}/dashboard`);
  await dismissToasts(page);
  const card = page
    .locator("div")
    .filter({ has: page.getByText(/^(Revenue|Earned.*)$/i) })
    .last();
  const text = await card.innerText();
  const amount = text.match(/([\d,]+\.\d{2})\s*MAD/);
  if (!amount) throw new Error(`no amount on the paid-invoice card: "${text.replace(/\s+/g, " ")}"`);
  return parseFloat(amount[1].replace(/,/g, ""));
}

await step(page, "mark an invoice as sent, then paid, and see it on the dashboard", async () => {
  const before = await earnedTotal(page);

  // A second invoice of its own, so the amount added is known exactly.
  // Saving goes straight to it, which is also where the status buttons are.
  const { path: draftPath } = await createInvoice(page, {
    client: clientName,
    dueDate: "2026-12-31",
    lines: [{ description: "Consulting", quantity: 3, unitPrice: "40" }],
  });
  await dismissToasts(page);
  const body = await page.evaluate(() => document.body.innerText);
  if (!body.includes("120.00 MAD")) {
    throw new Error(`the new draft does not total 120.00 MAD: ${body.replace(/\s+/g, " ").slice(0, 160)}`);
  }
  // A draft offers "Mark as sent" and nothing else.
  if (await page.getByRole("button", { name: /^Mark as paid$/ }).count()) {
    throw new Error("a draft invoice offers 'Mark as paid'");
  }

  await page.getByRole("button", { name: /^Mark as sent$/ }).click();
  let msg = await toast(page);
  if (!/invoice marked as sent/i.test(msg)) throw new Error(`sent said: "${msg || "(none)"}"`);
  await dismissToasts(page);
  // No reload: the page itself must now offer the next move.
  await page.getByRole("button", { name: /^Mark as paid$/ }).waitFor({ timeout: 5000 });

  await page.getByRole("button", { name: /^Mark as paid$/ }).click();
  msg = await toast(page);
  if (!/invoice marked as paid/i.test(msg)) throw new Error(`paid said: "${msg || "(none)"}"`);
  await dismissToasts(page);

  // A paid invoice offers no status button, just the badge.
  const buttons = await page.getByRole("button", { name: /^Mark as (sent|paid)$/ }).count();
  if (buttons) throw new Error("a paid invoice still offers a status button");
  await page.locator("text=Paid").first().waitFor({ timeout: 5000 });

  // It stuck on the server, not only in React state.
  await openPage(page, `${WEB}${draftPath}`);
  await dismissToasts(page);
  if (await page.getByRole("button", { name: /^Mark as (sent|paid)$/ }).count()) {
    throw new Error("after a reload the invoice was not paid");
  }

  const after = await earnedTotal(page);
  const added = Math.round((after - before) * 100) / 100;
  if (added !== 120) {
    throw new Error(`the paid total went from ${before} to ${after} (+${added}), expected +120`);
  }
  return `draft -> sent -> paid, badge only when paid, dashboard ${before} -> ${after} (+120.00)`;
});
await dismissToasts(page);

// ---------------------------------------------------------------- 3.5
// A project can be finished from its own page, and completing one with
// unfinished tasks says so first.

await step(page, "set the status, then complete the project from its own page", async () => {
  await openPage(page, `${WEB}${projectPath}`);
  await dismissToasts(page);

  // The plain status control: no warning, it just saves.
  await page.locator("#project-status").selectOption("in_progress");
  let msg = await toast(page);
  if (!/in progress/i.test(msg)) {
    throw new Error(`setting In Progress said: "${msg || "(none)"}"`);
  }
  await dismissToasts(page);

  // 21 tasks are still open, so completing must warn before it saves.
  await page.getByRole("button", { name: /^Mark project as completed$/ }).click();
  const warning = page.getByText(/tasks on this project are not done yet/i);
  await warning.waitFor({ state: "visible", timeout: 5000 });
  const warningText = (await warning.innerText()).replace(/\s+/g, " ").trim();
  if (!/\b21 tasks\b/.test(warningText)) {
    throw new Error(`the warning did not count the open tasks: "${warningText}"`);
  }

  // Backing out must leave the project alone.
  await page.getByRole("button", { name: /^Keep working on it$/ }).click();
  await warning.waitFor({ state: "hidden", timeout: 5000 });
  if ((await page.locator("#project-status").inputValue()) !== "in_progress") {
    throw new Error("backing out of the warning changed the status anyway");
  }

  await page.getByRole("button", { name: /^Mark project as completed$/ }).click();
  await page.getByRole("button", { name: /^Complete it anyway$/ }).click();
  msg = await toast(page);
  if (!/marked as completed/i.test(msg)) {
    throw new Error(`completing said: "${msg || "(none)"}"`);
  }
  await dismissToasts(page);

  if ((await page.locator("#project-status").inputValue()) !== "completed") {
    throw new Error("the status control did not settle on Completed");
  }
  if (await page.getByRole("button", { name: /^Mark project as completed$/ }).count()) {
    throw new Error("the complete button is still offered on a completed project");
  }

  // And it survives a reload, so the change really reached the API.
  await openPage(page, `${WEB}${projectPath}`);
  await dismissToasts(page);
  if ((await page.locator("#project-status").inputValue()) !== "completed") {
    throw new Error("after a reload the project was not completed");
  }
  return `warned about 21 open tasks, "Keep working on it" kept In Progress, "Complete it anyway" stuck after a reload`;
});
await dismissToasts(page);

// ---------------------------------------------------------------- 3.7
// Nothing is deleted without being asked first: Cancel (and Escape) keep the
// item, the red Delete button removes it.

/** The confirm dialog, once it is on screen. */
async function confirmDialog(page) {
  const dialog = page.getByRole("dialog");
  await dialog.waitFor({ state: "visible", timeout: 5000 });
  return dialog;
}

await step(page, "deleting asks first: Cancel keeps the item, Delete removes it", async () => {
  // --- a task, on the run's own project
  await openPage(page, `${WEB}${projectPath}`);
  await dismissToasts(page);
  // Since 4.6 a task is a checklist <li>, not a table row.
  const taskRow = () => page.locator("li", { hasText: "Design the homepage" }).first();

  await taskRow().getByRole("button", { name: /^Delete$/ }).click();
  let dialog = await confirmDialog(page);
  const taskText = (await dialog.innerText()).replace(/\s+/g, " ").trim();
  if (!/Delete Design the homepage\?/.test(taskText) || !/can.t be undone/i.test(taskText)) {
    throw new Error(`the task dialog said: "${taskText}"`);
  }
  // The safe button has the focus, so Enter or Space can't delete anything.
  const focused = await page.evaluate(() => document.activeElement?.textContent?.trim());
  if (focused !== "Cancel") throw new Error(`focus landed on "${focused}", not Cancel`);

  // Escape is the other way out, and it must not delete either.
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden", timeout: 5000 });
  if (!(await taskRow().count())) throw new Error("Escape deleted the task");

  // Cancel: the dialog closes and the task stays.
  await taskRow().getByRole("button", { name: /^Delete$/ }).click();
  dialog = await confirmDialog(page);
  await dialog.getByRole("button", { name: /^Cancel$/ }).click();
  await dialog.waitFor({ state: "hidden", timeout: 5000 });
  if (!(await taskRow().count())) throw new Error("Cancel deleted the task anyway");
  if ((await toast(page)) !== "") throw new Error("Cancel showed a toast");
  await dismissToasts(page);
  await page.getByText(/\b\d+ of 21 done\b/).waitFor({ timeout: 5000 });

  // Delete: toast, and the row goes.
  await taskRow().getByRole("button", { name: /^Delete$/ }).click();
  dialog = await confirmDialog(page);
  await dialog.getByRole("button", { name: /^Delete$/ }).click();
  const taskMsg = await toast(page);
  if (!/task deleted/i.test(taskMsg)) throw new Error(`deleting the task said: "${taskMsg || "(none)"}"`);
  await dismissToasts(page);
  await page.getByText(/\b\d+ of 20 done\b/).waitFor({ timeout: 5000 });
  if (await taskRow().count()) throw new Error("the task row survived the delete");

  // --- a client of its own, so the run's data stays intact. Since 4.4 the
  // list is a ledger of links and Delete lives on the client's own page.
  const doomed = `Doomed Client ${stamp}`;
  await openPage(page, `${WEB}/clients`);
  if (!/added/i.test(await addClient(page, { "Full name *": doomed }))) {
    throw new Error("the throwaway client was not created");
  }
  await dismissToasts(page);
  const doomedPath = await openClientPage(page, doomed);

  await page.getByRole("button", { name: /^Delete$/ }).click();
  dialog = await confirmDialog(page);
  const clientText = (await dialog.innerText()).replace(/\s+/g, " ").trim();
  if (!/projects, tasks, expenses and invoices will be deleted too/i.test(clientText)) {
    throw new Error(`the client dialog does not warn about the cascade: "${clientText}"`);
  }
  await dialog.getByRole("button", { name: /^Cancel$/ }).click();
  await dialog.waitFor({ state: "hidden", timeout: 5000 });
  await page.waitForTimeout(500);
  if (new URL(page.url()).pathname !== doomedPath) {
    throw new Error("Cancel navigated away from the client page");
  }

  await page.getByRole("button", { name: /^Delete$/ }).click();
  dialog = await confirmDialog(page);
  await dialog.getByRole("button", { name: /^Delete$/ }).click();
  const clientMsg = await toast(page);
  if (!/client deleted/i.test(clientMsg)) throw new Error(`deleting the client said: "${clientMsg || "(none)"}"`);
  await page.waitForURL(/\/clients$/, { timeout: 10000 });
  await dismissToasts(page);

  // Gone for good, and the client the rest of the run depends on is untouched.
  await openPage(page, `${WEB}/clients`);
  await dismissToasts(page);
  await page.getByLabel("Search clients").fill(doomed);
  await page.waitForTimeout(800);
  if (await clientRowFor(page, doomed).count()) {
    throw new Error("the deleted client came back after a reload");
  }
  await page.getByLabel("Search clients").fill(clientName);
  await clientRowFor(page, clientName).waitFor({ state: "visible", timeout: 10000 });

  return `task: Escape and Cancel kept it (21), Delete removed it (20); client: Cancel kept it on its page, Delete removed it and returned to the list`;
});
await dismissToasts(page);

// ---------------------------------------------------------------- 3.8
// Every control in every form has a real label: an id with a matching
// htmlFor (or a hidden label where the grid gives a cell no other name).

/**
 * Each control in the open form, with the name a screen reader would read:
 * aria-label, then aria-labelledby, then a label[for], then a wrapping
 * label. Returns "" when the control has no name at all, which is the
 * failure this step is looking for.
 */
async function formControls(page) {
  return page.evaluate(() => {
    const forms = [...document.querySelectorAll("form")];
    const form = forms[forms.length - 1];
    if (!form) throw new Error("no form on the page");
    const text = (el) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
    return [...form.querySelectorAll("input, select, textarea")].map((el) => {
      const labelledBy = (el.getAttribute("aria-labelledby") ?? "")
        .split(/\s+/)
        .filter(Boolean)
        .map((id) => text(document.getElementById(id)))
        .join(" ")
        .trim();
      const forLabel = el.id
        ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)
        : null;
      const name =
        el.getAttribute("aria-label")?.trim() ||
        labelledBy ||
        text(forLabel) ||
        text(el.closest("label")) ||
        "";
      const describedBy = (el.getAttribute("aria-describedby") ?? "")
        .split(/\s+/)
        .filter(Boolean)
        .map((id) => text(document.getElementById(id)))
        .filter(Boolean);
      return {
        tag: el.tagName.toLowerCase(),
        type: el.getAttribute("type") ?? "",
        id: el.id,
        name,
        required: el.required,
        describedBy,
      };
    });
  });
}

/** Fail unless every control is named, and Playwright can find it by that name. */
async function checkLabels(page, formName) {
  const controls = await formControls(page);
  if (!controls.length) throw new Error(`${formName}: no controls found`);

  const nameless = controls.filter((c) => !c.name);
  if (nameless.length) {
    throw new Error(
      `${formName}: ${nameless.length} control(s) with no label: ` +
        nameless.map((c) => `${c.tag}${c.type ? `[${c.type}]` : ""}`).join(", "),
    );
  }
  const unlinked = controls.filter((c) => !c.id);
  if (unlinked.length) {
    throw new Error(`${formName}: ${unlinked.length} control(s) with no id`);
  }

  // The name is the one a test (or a screen reader user) would reach for.
  for (const c of controls) {
    const found = await page.getByLabel(c.name, { exact: true }).count();
    if (!found) {
      throw new Error(`${formName}: getByLabel("${c.name}") found nothing`);
    }
  }
  return controls;
}

await step(page, "every form control has a label linked to it", async () => {
  const summary = [];

  // Clients: the add panel.
  await openPage(page, `${WEB}/clients`);
  await dismissToasts(page);
  await page.getByRole("button", { name: "Add client", exact: true }).click();
  await clientPanel(page);
  let controls = await checkLabels(page, "client form");
  summary.push(`client ${controls.length}`);
  await page.getByRole("button", { name: /^Cancel$/ }).click();

  // Projects: the new-project form, with its selects and textarea.
  await openPage(page, `${WEB}/projects`);
  await dismissToasts(page);
  await newProjectButton(page).click();
  controls = await checkLabels(page, "project form");
  if (!controls.some((c) => c.tag === "select" && c.name.startsWith("Client"))) {
    throw new Error("the project form has no labelled Client select");
  }
  summary.push(`project ${controls.length}`);
  await page.getByRole("button", { name: /^Cancel$/ }).click();

  // The project page: its status select, then the task and expense forms.
  await openPage(page, `${WEB}${projectPath}`);
  await dismissToasts(page);
  const statusName = await page.evaluate(() => {
    const el = document.getElementById("project-status");
    const label = document.querySelector('label[for="project-status"]');
    return el && label ? label.textContent.trim() : "";
  });
  if (statusName !== "Status") {
    throw new Error(`the project status select is labelled "${statusName}"`);
  }
  // Since 4.6 a task is added from the inline box, and the panel is where
  // its other fields live — so it opens from a row's Edit.
  await page
    .locator("li", { has: page.locator('input[type="checkbox"]') })
    .first()
    .getByRole("button", { name: /^Edit$/ })
    .click();
  controls = await checkLabels(page, "task form");
  summary.push(`task ${controls.length}`);
  await page.getByRole("button", { name: /^Cancel$/ }).click();

  await logExpenseButton(page).click();
  controls = await checkLabels(page, "expense form");
  if (!controls.filter((c) => c.required).length) {
    throw new Error("nothing in the expense form is marked required");
  }
  summary.push(`expense ${controls.length}`);
  await page.getByRole("button", { name: /^Cancel$/ }).click();

  // Invoices: the line items are the hard case — a grid of unlabelled cells
  // before 3.8, each with its own label now. The editor is its own page
  // since 4.7, so there is no modal to open first.
  await openPage(page, `${WEB}/invoices/new`);
  await dismissToasts(page);
  await page.getByRole("button", { name: "Add line", exact: true }).click();
  controls = await checkLabels(page, "invoice form");
  const lineNames = controls.map((c) => c.name).filter((n) => /line \d/.test(n));
  if (lineNames.length !== 6) {
    throw new Error(`2 line items should give 6 named cells, got ${lineNames.length}: ${lineNames.join(", ")}`);
  }
  if (new Set(lineNames).size !== lineNames.length) {
    throw new Error(`the line items share labels: ${lineNames.join(", ")}`);
  }
  summary.push(`invoice ${controls.length} (${lineNames.length} line cells)`);

  // An error belongs to the field it is about (4.7): the description that is
  // nothing but spaces, and the unit price that was never filled in, each
  // carry their own message through aria-describedby.
  await chooseOption(page.getByLabel("Client *", { exact: true }), clientName);
  await page.getByLabel("Due date *", { exact: true }).fill("2026-12-31");
  for (const line of [1, 2]) {
    await page.getByLabel(`Description, line ${line} *`, { exact: true }).fill("   ");
    await page.getByLabel(`Quantity, line ${line} *`, { exact: true }).fill("1");
  }
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  const errToast = await toast(page);
  if (!/highlighted/i.test(errToast)) {
    throw new Error(`expected the "check the highlighted fields" error, got: "${errToast || "(none)"}"`);
  }
  await dismissToasts(page);
  const wired = await formControls(page);
  const needDescription = wired.filter((c) =>
    c.describedBy.some((d) => /Describe this line/i.test(d)),
  );
  const needPrice = wired.filter((c) =>
    c.describedBy.some((d) => /More than 0/i.test(d)),
  );
  if (needDescription.length !== 2 || needPrice.length !== 2) {
    throw new Error(
      `${needDescription.length} description cell(s) and ${needPrice.length} price cell(s) point at their own message, expected 2 and 2`,
    );
  }
  // And the message sits on the right cell, not on the whole block.
  if (!needDescription.every((c) => /^Description, line/.test(c.name))) {
    throw new Error(`a non-description cell carries the description error: ${needDescription.map((c) => c.name).join(", ")}`);
  }
  await leaveEditor(page);

  return `${summary.join(", ")} controls, all named and reachable by getByLabel; each line error is on its own cell via aria-describedby`;
});
await dismissToasts(page);

// ---------------------------------------------------------------- 3.9
// Every amount is MAD now, through the one formatMoney() helper: no page may
// still print a dollar sign.

await step(page, "every page shows MAD and no dollar sign", async () => {
  const pages = [
    ["dashboard", `${WEB}/dashboard`],
    ["clients", `${WEB}/clients`],
    ["projects", `${WEB}/projects`],
    ["project", `${WEB}${projectPath}`],
    ["invoices", `${WEB}/invoices`],
    ["invoice", `${WEB}${invoicePath}`],
    ["print view", `${WEB}${invoicePath}/print`],
  ];

  const withMoney = [];
  for (const [name, url] of pages) {
    await openPage(page, url);
    await dismissToasts(page);
    await hideDevOverlay(page);
    const text = await page.evaluate(() => document.body.innerText);
    if (text.includes("$")) {
      const line = text.split("\n").find((l) => l.includes("$")) ?? "";
      throw new Error(`${name} still shows a dollar sign: "${line.trim().slice(0, 80)}"`);
    }
    if (/\d+\.\d{2}\s*MAD/.test(text)) withMoney.push(name);
  }

  // The money that is on screen is formatted, not raw: two decimals, a
  // thousands separator over 999, and MAD after the amount.
  await openPage(page, `${WEB}${invoicePath}`);
  await dismissToasts(page);
  const invoiceText = await page.evaluate(() => document.body.innerText);
  if (!/\b51\.00 MAD\b/.test(invoiceText)) {
    throw new Error(`the invoice total is not "51.00 MAD": ${invoiceText.replace(/\s+/g, " ").slice(0, 160)}`);
  }

  // And the money inputs say which currency they want.
  await openPage(page, `${WEB}/projects`);
  await dismissToasts(page);
  await newProjectButton(page).click();
  await page.getByLabel("Budget (MAD)", { exact: true }).waitFor({ timeout: 5000 });
  await page.getByRole("button", { name: /^Cancel$/ }).click();

  return `no "$" on ${pages.length} pages, amounts read "51.00 MAD" on ${withMoney.join(", ")}, Budget (MAD) on the project form`;
});
await dismissToasts(page);

// ---------------------------------------------------------------- 3.11
// A record that isn't there gets a page saying so, with a way back — not an
// error toast over an empty screen.

await step(page, "a deleted client, project or invoice shows a not-found page", async () => {
  const gone = "00000000-0000-4000-8000-000000000000";
  const seen = [];

  for (const [item, path, backLabel, list] of [
    ["client", `/clients/${gone}`, "Back to clients", "/clients"],
    ["project", `/projects/${gone}`, "Back to projects", "/projects"],
    ["invoice", `/invoices/${gone}`, "Back to invoices", "/invoices"],
  ]) {
    await openPage(page, `${WEB}${path}`);
    await hideDevOverlay(page);

    const heading = page.getByText(
      new RegExp(`This ${item} doesn.t exist or was deleted`, "i"),
    );
    await heading.waitFor({ state: "visible", timeout: 10000 });

    // The page says it, so a toast saying it again would be noise.
    const toasts = await page.locator('[role="status"]').count();
    if (toasts) {
      const text = await page.locator('[role="status"]').first().innerText();
      throw new Error(`the ${item} 404 page also toasted: "${text.trim()}"`);
    }

    // And the way back actually goes back.
    await page.getByRole("link", { name: backLabel }).click();
    await page.waitForURL(new RegExp(`${list}$`), { timeout: 10000 });
    seen.push(item);
    await dismissToasts(page);
  }

  return `${seen.join(" and ")} 404s show the message and the link back, no toast`;
}, { expected: /Failed to load resource.*404/i });
await dismissToasts(page);

// ---------------------------------------------------------------- 3.12
// Emptying an optional field in an edit form clears it, instead of the PATCH
// quietly leaving the old value in place.

await step(page, "erasing a client's phone in the edit form clears it", async () => {
  const phoned = `Phone Owner ${stamp}`;
  await openPage(page, `${WEB}/clients`);
  await dismissToasts(page);

  const added = await addClient(page, {
    "Full name *": phoned,
    Phone: "+212 600 000",
  });
  if (!/added/i.test(added)) throw new Error("the client was not created");
  await dismissToasts(page);

  const phonedPath = await openClientPage(page, phoned);
  if (!(await page.locator("body").innerText()).includes("+212 600 000")) {
    throw new Error("the phone never showed on the client page");
  }

  // Erase it in the side panel and save.
  await page.getByRole("button", { name: /^Edit$/ }).click();
  let panel = await clientPanel(page);
  await panel.getByLabel("Phone", { exact: true }).fill("");
  await panel.getByRole("button", { name: /^Save changes$/ }).click();
  const msg = await toast(page);
  if (!/updated/i.test(msg)) throw new Error(`saving said: "${msg || "(none)"}"`);
  await dismissToasts(page);

  // Gone after a reload, not just in the React tree that re-rendered.
  await openPage(page, `${WEB}${phonedPath}`);
  await dismissToasts(page);
  const after = await page.locator("body").innerText();
  if (after.includes("+212 600 000")) {
    throw new Error(`the phone survived the save: "${after.replace(/\s+/g, " ").slice(0, 160)}"`);
  }

  // And the panel reopens with an empty phone and the name intact.
  await page.getByRole("button", { name: /^Edit$/ }).click();
  panel = await clientPanel(page);
  const reopened = await panel.getByLabel("Phone", { exact: true }).inputValue();
  if (reopened !== "") throw new Error(`the form still holds "${reopened}"`);
  const name = await panel.getByLabel("Full name *", { exact: true }).inputValue();
  if (name !== phoned) throw new Error(`the name changed to "${name}"`);

  // Escape is the other way out of the panel (4.4).
  await page.keyboard.press("Escape");
  await panel.waitFor({ state: "detached", timeout: 5000 });

  return `phone cleared, gone from the client page after a reload, name untouched, Escape closes the panel`;
});
await dismissToasts(page);

// ---------------------------------------------------------------- 4.3
// The dashboard leads with what is wrong: an overdue invoice is named, and
// its row opens the invoice. A brand-new account gets the empty state.

await step(page, "the dashboard flags an overdue invoice and links to it", async () => {
  // An invoice whose due date has passed: /dashboard re-flags it as overdue.
  const due = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
  // "Save and mark as sent" is what gives a new invoice the sent status
  // (4.7): the two buttons are the status on a new invoice.
  const { number } = await createInvoice(page, {
    client: clientName,
    dueDate: due,
    lines: [{ description: "Late work", quantity: 1, unitPrice: "180" }],
    send: true,
  });
  await dismissToasts(page);

  await openPage(page, `${WEB}/dashboard`);
  await dismissToasts(page);
  await hideDevOverlay(page);

  const panel = page.locator("section").filter({ has: page.getByText("Needs attention") }).first();
  const row = panel.getByRole("link", { hasText: number.trim() });
  await row.waitFor({ state: "visible", timeout: 10000 });
  const rowText = (await row.innerText()).replace(/\s+/g, " ").trim();
  if (!/\d+ days overdue/.test(rowText)) throw new Error(`the row does not say how late it is: "${rowText}"`);
  if (!rowText.includes("180.00 MAD")) throw new Error(`the row does not show the amount: "${rowText}"`);

  // The four totals and the two ledgers are all there.
  const body = await page.evaluate(() => document.body.innerText);
  const missing = ["Earned", "Still owed", "Active projects", "Clients", "Recent invoices"]
    .filter((t) => !body.includes(t));
  if (missing.length) throw new Error(`missing from the dashboard: ${missing.join(", ")}`);
  if (!/Good (morning|afternoon|evening)/.test(body)) throw new Error("no greeting");

  // Following the row opens that invoice. Compare the href it carries with
  // where we land — reading the page's text would race its loading spinner.
  const href = await row.getAttribute("href");
  await row.click();
  await page.waitForURL(/\/invoices\/[0-9a-f-]{36}$/, { timeout: 10000 });
  const landed = new URL(page.url()).pathname;
  if (landed !== href) throw new Error(`the row points at ${href} but opened ${landed}`);
  await page.getByText(number.trim()).first().waitFor({ timeout: 10000 });

  await openPage(page, `${WEB}/dashboard`);
  await dismissToasts(page);
  await hideDevOverlay(page);
  for (const [name, w, h] of [["desktop", 1440, 900], ["mobile", 390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    await hideDevOverlay(page);
    await page.screenshot({ path: join(SHOTS, `dashboard-${name}.png`), fullPage: true });
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    if (width > w) throw new Error(`${name}: scrollWidth ${width} wider than ${w}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  return `"${rowText.slice(0, 60)}…" opens the invoice; screenshots at 1440 and 390`;
});
await dismissToasts(page);

// --------------------------------------------------------------- 4.4b
// One container: the logo in the top bar and the page's own heading start at
// the same x on every page, at both sizes. Every page used to set its own
// max-width, so each one began somewhere different.

await step(page, "every page lines its title up with the logo", async () => {
  const pages = [
    ["dashboard", `${WEB}/dashboard`],
    ["clients", `${WEB}/clients`],
    ["projects", `${WEB}/projects`],
    ["project", `${WEB}${projectPath}`],
    ["invoices", `${WEB}/invoices`],
    ["invoice", `${WEB}${invoicePath}`],
    ["settings", `${WEB}/settings`],
  ];

  const report = [];
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    for (const [name, url] of pages) {
      await openPage(page, url);
      await dismissToasts(page);
      await hideDevOverlay(page);

      const edges = await page.evaluate(() => {
        const header = document.querySelector("header");
        // The logo is the first link in the bar that is actually on screen —
        // the bar renders a phone row and a desktop row, one of them hidden.
        const logo = [...header.querySelectorAll('a[href="/"]')].find(
          (el) => el.getBoundingClientRect().width > 0,
        );
        const main = document.querySelector("main");
        const heading = main.querySelector("h1");
        if (!logo || !heading) return null;
        return {
          logo: logo.getBoundingClientRect().left,
          heading: heading.getBoundingClientRect().left,
        };
      });

      if (!edges) throw new Error(`${name} at ${width}px: no logo or no h1`);
      const drift = Math.abs(edges.logo - edges.heading);
      if (drift > 1) {
        throw new Error(
          `${name} at ${width}px: the title starts at ${Math.round(edges.heading)}px, the logo at ${Math.round(edges.logo)}px`,
        );
      }
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      if (scrollWidth > width) {
        throw new Error(`${name} at ${width}px: scrollWidth ${scrollWidth}`);
      }
    }
    report.push(`${width}px: ${pages.length} pages aligned`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // The four 1440px screenshots for the step's record.
  for (const [name, url] of [
    ["dashboard", `${WEB}/dashboard`],
    ["clients", `${WEB}/clients`],
    ["projects", `${WEB}/projects`],
    ["invoice", `${WEB}${invoicePath}`],
  ]) {
    await openPage(page, url);
    await dismissToasts(page);
    await hideDevOverlay(page);
    await page.screenshot({ path: join(SHOTS, `width-${name}-1440.png`), fullPage: true });
  }

  return report.join(", ") + "; 4 screenshots at 1440";
});
await dismissToasts(page);

// One date format everywhere: "20 Dec 2026", never 12/31/2026.
await step(page, "every date reads the same way", async () => {
  const DMY = /\b\d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}\b/;
  // A slashed date is the format this step exists to rule out. The greeting
  // keeps its long form ("Sunday, 20 December 2026"), which is neither.
  const SLASHED = /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/;

  const seen = [];
  for (const [name, url, reveal] of [
    // The run's project has no start or end date; its dated row is the
    // expense, which is on the project page with everything else.
    ["project expenses", `${WEB}${projectPath}`, null],
    ["invoices", `${WEB}/invoices`, null],
    ["invoice", `${WEB}${invoicePath}`, null],
    ["print view", `${WEB}${invoicePath}/print`, null],
  ]) {
    await openPage(page, url);
    await dismissToasts(page);
    await hideDevOverlay(page);
    if (reveal) await page.getByRole("button", { name: reveal }).click();
    const text = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, " ");
    const slashed = text.match(SLASHED);
    if (slashed) throw new Error(`${name} still shows "${slashed[0]}"`);
    const found = text.match(DMY);
    if (!found) throw new Error(`${name} shows no date in "20 Dec 2026" form`);
    seen.push(`${name} "${found[0]}"`);
  }

  // And the one deliberate exception is still the long form.
  await openPage(page, `${WEB}/dashboard`);
  await dismissToasts(page);
  const greeting = await page.evaluate(() => document.body.innerText);
  if (!/\b\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December) \d{4}\b/.test(greeting)) {
    throw new Error("the dashboard greeting lost its long date");
  }
  return seen.join(", ") + "; dashboard keeps the long form";
});
await dismissToasts(page);

// One brand: the invoice and its print view say "Freelance Manager", with a
// space, and carry the same mark as the top bar.
await step(page, "the invoice and print view carry one brand", async () => {
  for (const [name, url] of [
    ["invoice", `${WEB}${invoicePath}`],
    ["print view", `${WEB}${invoicePath}/print`],
  ]) {
    await openPage(page, url);
    await dismissToasts(page);
    await hideDevOverlay(page);
    const text = await page.evaluate(() => document.body.innerText);
    if (text.includes("FreelanceManager")) {
      throw new Error(`${name} still says "FreelanceManager" without the space`);
    }
    if (!text.includes("Freelance Manager")) {
      throw new Error(`${name} does not name the app at all`);
    }
    // The top bar's mark: a folded invoice corner, the one path it is drawn
    // from. The old invoice icon was three lines in a rounded square.
    const marks = await page.evaluate(() =>
      [...document.querySelectorAll("svg path")].filter((p) =>
        (p.getAttribute("d") ?? "").startsWith("M5 2h11l6 6v16H5z"),
      ).length,
    );
    if (marks === 0) throw new Error(`${name} does not use the top bar's logo`);
  }
  return 'both say "Freelance Manager" and use the folded-corner mark';
});
await dismissToasts(page);

// Money boxes start empty, so a budget of 0 is something you chose.
await step(page, "money inputs start empty with a 0.00 placeholder", async () => {
  const checks = [];

  await openPage(page, `${WEB}/projects`);
  await dismissToasts(page);
  await newProjectButton(page).click();
  const budget = page.getByLabel("Budget (MAD)", { exact: true });
  await budget.waitFor({ state: "visible", timeout: 10000 });
  if ((await budget.inputValue()) !== "") {
    throw new Error(`budget starts at "${await budget.inputValue()}"`);
  }
  if ((await budget.getAttribute("placeholder")) !== "0.00") {
    throw new Error(`budget placeholder is "${await budget.getAttribute("placeholder")}"`);
  }
  checks.push("budget");
  await page.getByRole("button", { name: /^Cancel$/ }).click();

  await openPage(page, `${WEB}${projectPath}`);
  await dismissToasts(page);
  await logExpenseButton(page).click();
  const amount = page.getByLabel("Amount (MAD) *", { exact: true });
  await amount.waitFor({ state: "visible", timeout: 10000 });
  if ((await amount.inputValue()) !== "") {
    throw new Error(`expense amount starts at "${await amount.inputValue()}"`);
  }
  checks.push("expense amount");
  await page.getByRole("button", { name: /^Cancel$/ }).click();

  await openPage(page, `${WEB}/invoices/new`);
  await dismissToasts(page);
  const price = page.getByLabel("Unit price (MAD), line 1 *", { exact: true });
  await price.waitFor({ state: "visible", timeout: 10000 });
  if ((await price.inputValue()) !== "") {
    throw new Error(`unit price starts at "${await price.inputValue()}"`);
  }
  const qty = page.getByLabel("Quantity, line 1 *", { exact: true });
  if ((await qty.inputValue()) !== "1") {
    throw new Error(`quantity starts at "${await qty.inputValue()}", expected 1`);
  }
  checks.push("unit price (quantity still 1)");
  await leaveEditor(page);

  return checks.join(", ") + " all start empty";
});
await dismissToasts(page);

// Every form is the same panel now: the project, task and expense forms are
// no longer centred modals.
await step(page, "the project, task and expense forms are side panels", async () => {
  const opened = [];

  const panelShape = async (what) => {
    const panel = page.getByRole("dialog").first();
    await panel.waitFor({ state: "visible", timeout: 10000 });
    const box = await panel.boundingBox();
    const view = page.viewportSize();
    // A panel reaches the right edge of the window; a centred modal does not.
    const gap = view.width - (box.x + box.width);
    if (gap > 2) throw new Error(`the ${what} form sits ${Math.round(gap)}px from the right edge`);
    if (Math.round(box.height) < view.height - 2) {
      throw new Error(`the ${what} form is ${Math.round(box.height)}px of ${view.height} tall`);
    }
    // Escape closes it, like every other panel.
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "detached", timeout: 5000 });
    opened.push(what);
  };

  await openPage(page, `${WEB}/projects`);
  await dismissToasts(page);
  await newProjectButton(page).click();
  await panelShape("project");

  await openPage(page, `${WEB}${projectPath}`);
  await dismissToasts(page);
  await page
    .locator("li", { has: page.locator('input[type="checkbox"]') })
    .first()
    .getByRole("button", { name: /^Edit$/ })
    .click();
  await panelShape("task");

  await logExpenseButton(page).click();
  await panelShape("expense");

  return `${opened.join(", ")} — all full-height panels against the right edge, Escape closes each`;
});
await dismissToasts(page);

// ---------------------------------------------------------------- 4.6
// The project page: a checklist that ticks in one click, a task added by
// pressing Enter, expenses that total, and a budget bar whose numbers are
// the summary endpoint's numbers.

await step(page, "project page: checklist, expenses total and budget bar", async () => {
  await openPage(page, `${WEB}${projectPath}`);
  await dismissToasts(page);
  await hideDevOverlay(page);

  const counter = page.getByText(/\b\d+ of \d+ done\b/).first();
  const readCount = async () => {
    const m = (await counter.innerText()).match(/(\d+) of (\d+) done/);
    if (!m) throw new Error("no task counter on the page");
    return { done: Number(m[1]), total: Number(m[2]) };
  };

  // 1. Ticking a task marks it done, and the count follows.
  const before = await readCount();
  const firstOpen = page
    .locator("li", { has: page.locator('input[type="checkbox"]:not(:checked)') })
    .first();
  await firstOpen.locator('input[type="checkbox"]').check();
  await page.waitForFunction(
    (was) => {
      const el = [...document.querySelectorAll("span")].find((n) =>
        /^\d+ of \d+ done$/.test(n.textContent ?? ""),
      );
      const m = el?.textContent?.match(/(\d+) of/);
      return m ? Number(m[1]) === was + 1 : false;
    },
    before.done,
    { timeout: 10000 },
  );
  const ticked = await readCount();
  if (ticked.done !== before.done + 1 || ticked.total !== before.total) {
    throw new Error(`count went ${before.done}/${before.total} -> ${ticked.done}/${ticked.total}`);
  }

  // It survives a reload: the tick was saved, not just drawn.
  await openPage(page, `${WEB}${projectPath}`);
  await dismissToasts(page);
  const afterReload = await readCount();
  if (afterReload.done !== ticked.done) {
    throw new Error(`after a reload the count is ${afterReload.done}, not ${ticked.done}`);
  }

  // 2. A task added by pressing Enter.
  const typed = `Typed task ${stamp}`;
  const box = page.getByLabel("New task", { exact: true });
  await box.fill(typed);
  await box.press("Enter");
  await page.getByText(typed, { exact: true }).waitFor({ timeout: 10000 });
  const added = await readCount();
  if (added.total !== afterReload.total + 1) {
    throw new Error(`the total went ${afterReload.total} -> ${added.total}`);
  }
  if ((await box.inputValue()) !== "") throw new Error("the box kept the text");

  // 3. An expense, and the total underneath it.
  const expensesSection = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Expenses", exact: true }) });
  const readTotal = async () => {
    const text = await expensesSection.innerText();
    const m = text.match(/Total\s+([\d,]+\.\d{2}) MAD/);
    if (!m) throw new Error(`no expenses total: "${text.replace(/\s+/g, " ").slice(0, 120)}"`);
    return parseFloat(m[1].replace(/,/g, ""));
  };
  const totalBefore = await readTotal();
  await logExpenseButton(page).click();
  const panel = page.getByRole("dialog").first();
  await panel.waitFor({ state: "visible", timeout: 10000 });
  await panel.getByLabel("Description *", { exact: true }).fill("Stock photos");
  await panel.getByLabel("Amount (MAD) *", { exact: true }).fill("40.25");
  await panel.getByLabel("Date *", { exact: true }).fill("2026-12-04");
  await panel.getByRole("button", { name: /^Log expense$/ }).click();
  if (!/added/i.test(await toast(page))) throw new Error("the expense was not added");
  await dismissToasts(page);
  await page.waitForFunction(
    (want) => (document.body.innerText.match(/Total\s+[\d,]+\.\d{2} MAD/) ?? [""])[0].includes(want),
    (totalBefore + 40.25).toFixed(2),
    { timeout: 10000 },
  );
  const totalAfter = await readTotal();
  if (Math.abs(totalAfter - (totalBefore + 40.25)) > 0.001) {
    throw new Error(`the total went ${totalBefore} -> ${totalAfter}, expected +40.25`);
  }

  // 4. The budget bar shows what the summary endpoint says.
  const summary = await page.evaluate(async (path) => {
    const id = path.split("/").pop();
    const token = localStorage.getItem("token");
    const res = await fetch(`http://localhost:3001/projects/${id}/summary`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.json();
  }, projectPath);
  const money = (n) =>
    n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const body = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, " ");
  for (const [label, value] of [
    ["invoiced", summary.invoiced],
    ["paid", summary.paid],
    ["expenses", summary.expenses],
  ]) {
    if (!body.includes(`${money(value)} MAD`)) {
      throw new Error(`the page does not show ${label} ${money(value)} MAD`);
    }
  }
  if (Math.abs(summary.expenses - totalAfter) > 0.001) {
    throw new Error(`summary expenses ${summary.expenses} but the list totals ${totalAfter}`);
  }
  if (!/invoiced of|No budget set/.test(body)) {
    throw new Error("the budget figures are not written out in words");
  }

  for (const [name, w, h] of [["desktop", 1440, 900], ["mobile", 390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    await hideDevOverlay(page);
    await page.screenshot({ path: join(SHOTS, `project-${name}.png`), fullPage: true });
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    if (width > w) throw new Error(`${name}: scrollWidth ${width} wider than ${w}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  return `tick ${before.done}->${ticked.done} of ${ticked.total} and stuck; Enter added a task (${added.total}); expenses ${totalBefore} -> ${totalAfter}; bar matches the summary`;
});
await dismissToasts(page);

await step(page, '"Create invoice from this project" arrives with both filled in', async () => {
  await openPage(page, `${WEB}${projectPath}`);
  await dismissToasts(page);
  await page.getByRole("link", { name: /^Create invoice from this project$/ }).click();
  await page.waitForURL(/\/invoices\/new\?clientId=[0-9a-f-]+&projectId=[0-9a-f-]+/, { timeout: 10000 });

  const clientSelect = page.getByLabel("Client *", { exact: true });
  await clientSelect.waitFor({ state: "visible", timeout: 10000 });
  await page.waitForFunction(
    (expected) =>
      [...document.querySelectorAll("select")].some(
        (el) => el.selectedOptions[0]?.textContent?.trim() === expected,
      ),
    clientName,
    { timeout: 10000 },
  );
  const chosenClient = await clientSelect.evaluate((el) => el.selectedOptions[0]?.textContent?.trim());
  if (chosenClient !== clientName) {
    throw new Error(`the form opened on client "${chosenClient}"`);
  }
  const chosenProject = await page
    .getByLabel("Project", { exact: true })
    .evaluate((el) => el.selectedOptions[0]?.textContent?.trim());
  if (chosenProject !== projectTitle) {
    throw new Error(`the form opened on project "${chosenProject}", not "${projectTitle}"`);
  }
  // Nothing was typed, so Cancel leaves without asking anything.
  await leaveEditor(page);
  return `/invoices/new opened with client "${chosenClient}" and project "${chosenProject}" already chosen`;
});
await dismissToasts(page);

// ---------------------------------------------------------------- 4.7
// The invoice editor as a page: suggestions from the project, a total that
// follows what is typed and survives the save, and a question before the
// page is left with unsaved work on it.

await step(page, "the editor suggests a project's done work, and the totals agree", async () => {
  // A project of its own, so what is on offer is exactly what this step put
  // there: one done task, one expense, and one task that is not done.
  const label = `Editor ${stamp}`;
  const client = await apiPost("/clients", { fullName: `${label} Client` });
  const project = await apiPost("/projects", { title: `${label} Project`, clientId: client.id });
  await apiPost(`/projects/${project.id}/tasks`, { title: `${label} done task`, status: "done" });
  await apiPost(`/projects/${project.id}/tasks`, { title: `${label} open task` });
  await apiPost(`/projects/${project.id}/expenses`, {
    description: `${label} hosting`,
    amount: 25.5,
    date: "2026-12-01",
  });

  await openPage(page, `${WEB}/invoices/new?clientId=${client.id}&projectId=${project.id}`);
  await dismissToasts(page);
  const panel = page.getByRole("region", { name: "Suggested from this project" });
  await panel.waitFor({ state: "visible", timeout: 10000 });
  const chips = await panel.getByRole("button").allInnerTexts();
  if (chips.length !== 2) {
    throw new Error(`${chips.length} suggestions offered, expected 2: ${chips.join(" | ")}`);
  }
  if (chips.join(" ").includes("open task")) {
    throw new Error("a task that is not done was offered as a line");
  }

  const taskChip = panel.getByRole("button", { name: new RegExp(`${label} done task`) });
  const expenseChip = panel.getByRole("button", { name: new RegExp(`${label} hosting`) });
  await taskChip.click();
  await expenseChip.click();

  // The task brings its title and no price; the expense brings its amount.
  const value = (name) => page.getByLabel(name, { exact: true }).inputValue();
  if ((await value("Description, line 1 *")) !== `${label} done task`) {
    throw new Error(`line 1 reads "${await value("Description, line 1 *")}"`);
  }
  if ((await value("Unit price (MAD), line 1 *")) !== "") {
    throw new Error(`the task arrived priced at "${await value("Unit price (MAD), line 1 *")}"`);
  }
  if ((await value("Description, line 2 *")) !== `${label} hosting`) {
    throw new Error(`line 2 reads "${await value("Description, line 2 *")}"`);
  }
  if (Number(await value("Unit price (MAD), line 2 *")) !== 25.5) {
    throw new Error(`the expense arrived at "${await value("Unit price (MAD), line 2 *")}", expected 25.5`);
  }

  // Added once: both now read as added, and clicking again adds nothing.
  if (await taskChip.isEnabled()) throw new Error("an added suggestion can be added again");
  const readAsAdded = await panel.getByRole("button", { name: /added$/ }).count();
  if (readAsAdded !== 2) {
    throw new Error(`${readAsAdded} suggestions say they are added, expected 2`);
  }
  await taskChip.click({ force: true, timeout: 2000 }).catch(() => {});
  const lineCount = await page.getByLabel(/^Description, line \d+ \*$/).count();
  if (lineCount !== 2) throw new Error(`${lineCount} lines after a second click, expected 2`);

  // The total follows what is typed: 2 x 400 + 1 x 25.50.
  await page.getByLabel("Quantity, line 1 *", { exact: true }).fill("2");
  await page.getByLabel("Unit price (MAD), line 1 *", { exact: true }).fill("400");
  const live = (await liveTotal(page)).trim();
  if (live !== "825.50 MAD") throw new Error(`the live total reads "${live}", expected 825.50 MAD`);

  const widths = [];
  for (const [name, w, h] of [["desktop", 1440, 900], ["mobile", 390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    await hideDevOverlay(page);
    await page.screenshot({ path: join(SHOTS, `invoice-editor-${name}.png`), fullPage: true });
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    if (scrollWidth > w) throw new Error(`${name}: scrollWidth ${scrollWidth} wider than ${w}`);
    widths.push(`${name} ${scrollWidth}px`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // And what the invoice is worth once saved is what the editor said.
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await page.waitForURL(/\/invoices\/[0-9a-f-]{36}$/, { timeout: 15000 });
  editorInvoicePath = new URL(page.url()).pathname;
  const number = await invoiceNumberOn(page);
  const saved = await page.evaluate(() => document.body.innerText);
  if (!saved.includes("825.50 MAD")) {
    throw new Error(`${number} does not total 825.50 MAD: ${saved.replace(/\s+/g, " ").slice(0, 160)}`);
  }
  return `2 suggestions (the open task withheld), added once each, live ${live} = saved total on ${number}; ${widths.join(", ")}`;
});
await dismissToasts(page);

await step(page, "editing an invoice changes a quantity and the total follows", async () => {
  await openPage(page, `${WEB}${editorInvoicePath}`);
  await dismissToasts(page);
  await page.getByRole("link", { name: /^Edit$/ }).click();
  await page.waitForURL(/\/invoices\/[0-9a-f-]{36}\/edit$/, { timeout: 10000 });

  const qty = page.getByLabel("Quantity, line 1 *", { exact: true });
  await qty.waitFor({ state: "visible", timeout: 10000 });
  if ((await qty.inputValue()) !== "2") {
    throw new Error(`the editor opened on quantity "${await qty.inputValue()}", expected 2`);
  }
  const before = (await liveTotal(page)).trim();
  await qty.fill("3");
  const after = (await liveTotal(page)).trim();
  if (after !== "1,225.50 MAD") {
    throw new Error(`after 2 -> 3 the total reads "${after}", expected 1,225.50 MAD`);
  }

  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await page.waitForURL(/\/invoices\/[0-9a-f-]{36}$/, { timeout: 15000 });
  await invoiceNumberOn(page);
  const text = await page.evaluate(() => document.body.innerText);
  if (!text.includes("1,225.50 MAD")) {
    throw new Error(`the saved invoice does not total 1,225.50 MAD: ${text.replace(/\s+/g, " ").slice(0, 160)}`);
  }
  return `quantity 2 -> 3, total ${before} -> ${after}, and the invoice page agrees`;
});
await dismissToasts(page);

await step(page, "a quantity of 1.5 totals, saves and prints as 1.5", async () => {
  await openPage(page, `${WEB}${editorInvoicePath}/edit`);
  await dismissToasts(page);
  const qty = page.getByLabel("Quantity, line 1 *", { exact: true });
  await qty.waitFor({ state: "visible", timeout: 10000 });
  const price = Number(await page.getByLabel(/^Unit price \(.+\), line 1 \*$/).inputValue());
  const money = (n) => `${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MAD`;
  const parse = (t) => Number(t.replace(/[^0-9.]/g, ""));
  const before = parse((await liveTotal(page)).trim());
  const oldQty = Number(await qty.inputValue());
  // Same half-up, whole-cents sum as the API's lineAmount().
  const line = (q) => Math.round((Math.round(q * 100) * Math.round(price * 100)) / 100) / 100;
  const expected = money(Math.round((before - line(oldQty) + line(1.5)) * 100) / 100);

  await qty.fill("1.5");
  const after = (await liveTotal(page)).trim();
  if (after !== expected) throw new Error(`with 1.5 the live total reads "${after}", expected ${expected}`);
  if ((await qty.getAttribute("inputmode")) !== "decimal") {
    throw new Error("the quantity input does not offer a decimal keypad on phones");
  }

  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await page.waitForURL(/\/invoices\/[0-9a-f-]{36}$/, { timeout: 15000 });
  await invoiceNumberOn(page);
  const cells = await page.locator("article [role=row] [role=cell]").allInnerTexts();
  if (!cells.some((c) => c.trim() === "1.5")) {
    throw new Error(`the invoice page shows no "1.5" quantity: ${cells.slice(0, 8).join(" | ")}`);
  }
  const text = await page.evaluate(() => document.body.innerText);
  if (!text.includes(expected)) throw new Error(`the saved invoice does not total ${expected}`);
  return `quantity ${oldQty} -> 1.5 at ${money(price)}, live and saved total ${expected}, the invoice shows 1.5`;
});
await dismissToasts(page);

await step(page, "leaving the editor with unsaved changes asks first", async () => {
  const invoicesLink = () => page.locator('a[href="/invoices"]:visible').first();

  await openPage(page, `${WEB}${editorInvoicePath}/edit`);
  await dismissToasts(page);
  const desc = page.getByLabel("Description, line 1 *", { exact: true });
  await desc.waitFor({ state: "visible", timeout: 10000 });
  const here = new URL(page.url()).pathname;
  await desc.fill("Changed but not saved");

  await invoicesLink().click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor({ state: "visible", timeout: 5000 });
  const asked = (await dialog.innerText()).replace(/\s+/g, " ").trim();
  if (!/without saving/i.test(asked)) throw new Error(`the dialog says "${asked}"`);

  // Cancel keeps both the page and what was typed on it.
  await dialog.getByRole("button", { name: /^Cancel$/ }).click();
  await page.waitForTimeout(400);
  if (new URL(page.url()).pathname !== here) {
    throw new Error(`Cancel left anyway, now on ${new URL(page.url()).pathname}`);
  }
  if ((await desc.inputValue()) !== "Changed but not saved") {
    throw new Error("Cancel kept the page but lost the change");
  }

  // Confirming goes, and the invoice keeps the line it was saved with.
  await invoicesLink().click();
  await page.getByRole("dialog").getByRole("button", { name: /^Leave without saving$/ }).click();
  await page.waitForURL(/\/invoices$/, { timeout: 10000 });
  await openPage(page, `${WEB}${editorInvoicePath}`);
  await dismissToasts(page);
  if ((await page.evaluate(() => document.body.innerText)).includes("Changed but not saved")) {
    throw new Error("an abandoned edit reached the invoice");
  }

  // An editor nobody typed in asks nothing.
  await openPage(page, `${WEB}${editorInvoicePath}/edit`);
  await dismissToasts(page);
  await page.getByLabel("Description, line 1 *", { exact: true }).waitFor({ state: "visible", timeout: 10000 });
  await invoicesLink().click();
  await page.waitForURL(/\/invoices$/, { timeout: 10000 });
  if (await page.getByRole("dialog").count()) throw new Error("an untouched editor still asked");

  return `"${asked.slice(0, 48)}…" — Cancel keeps the page and the edit, confirming leaves it behind, untouched asks nothing`;
});
await dismissToasts(page);

// ---------------------------------------------------------------- 4.8
// The invoices ledger, the invoice page with the other invoices beside it,
// and the print view on A4.

/** The invoice the print step prints, filled in by the step before it. */
let paidInvoicePath = null;

await step(page, "invoices: tab counts, the rows they promise and an overdue due date", async () => {
  await page.setViewportSize({ width: 1440, height: 900 });

  // An invoice that is already late. Sent with a due date nine days gone:
  // the API turns it overdue the next time the list is read.
  const { id: clientId } = (await apiGet("/clients")).data.find(
    (c) => c.fullName === clientName,
  ) ?? {};
  if (!clientId) throw new Error(`the run's client "${clientName}" is gone`);
  const past = new Date(Date.now() - 9 * 86400000).toISOString().slice(0, 10);
  const late = await apiPost("/invoices", {
    clientId,
    dueDate: past,
    status: "sent",
    items: [{ description: "Late work", quantity: 1, unitPrice: 180 }],
  });

  await openPage(page, `${WEB}/invoices`);
  await dismissToasts(page);
  await hideDevOverlay(page);

  // Every tab says how many it holds, and All is the sum of the others.
  const labels = await page.getByRole("tab").allInnerTexts();
  if (labels.length !== 5) throw new Error(`${labels.length} tabs, expected 5`);
  const countOf = (text) => {
    const m = text.replace(/\s+/g, " ").match(/(\d+)\s*$/);
    if (!m) throw new Error(`tab "${text}" shows no count`);
    return Number(m[1]);
  };
  const counts = Object.fromEntries(
    labels.map((t) => [t.replace(/\s*\d+\s*$/, "").trim(), countOf(t)]),
  );
  const summed = counts.Draft + counts.Sent + counts.Paid + counts.Overdue;
  if (counts.All !== summed) {
    throw new Error(`All says ${counts.All} but the other tabs add to ${summed}`);
  }
  if (counts.Overdue < 1) throw new Error("the late invoice was not counted as overdue");

  // And the count on a tab is the number of rows it actually shows.
  // `a.ledger-row`, not every /invoices/ link: "New invoice" points at
  // /invoices/new and would be counted as a sixth invoice.
  const rowCount = () => page.locator('a.ledger-row[href^="/invoices/"]').count();
  const onAll = await rowCount();
  if (onAll !== Math.min(counts.All, 20)) {
    throw new Error(`All shows ${onAll} rows for a count of ${counts.All}`);
  }
  for (const tab of ["Overdue", "Paid", "Draft"]) {
    await page.getByRole("tab", { name: new RegExp(`^${tab}`) }).click();
    await page.waitForTimeout(700);
    const shown = await rowCount();
    if (shown !== Math.min(counts[tab], 20)) {
      throw new Error(`${tab} shows ${shown} rows for a count of ${counts[tab]}`);
    }
    // An empty tab says so rather than showing nothing at all.
    if (counts[tab] === 0) {
      const body = await page.evaluate(() => document.body.innerText);
      if (!new RegExp(`No ${tab.toLowerCase()} invoices`, "i").test(body)) {
        throw new Error(`the empty ${tab} tab says nothing`);
      }
    }
  }
  await page.getByRole("tab", { name: /^All/ }).click();
  await page.waitForTimeout(700);

  // The late invoice's due date is in the due colour; a draft's is not.
  const dueCell = (number) =>
    page
      .locator('a[href^="/invoices/"]', { hasText: number })
      .first()
      .locator("span.num")
      .filter({ hasText: /\d{1,2} [A-Za-z]{3} \d{4}/ })
      .first();
  const lateColour = await dueCell(late.invoiceNumber).evaluate(
    (el) => getComputedStyle(el).color,
  );
  // --color-due is #9a4512.
  if (lateColour !== "rgb(154, 69, 18)") {
    throw new Error(`the overdue invoice's due date is ${lateColour}, not the due colour`);
  }
  // Rows are links and nothing else: no View / Edit / Delete, and no
  // shouted column headings either.
  const rowButtons = await page.locator('a[href^="/invoices/"] button').count();
  if (rowButtons) throw new Error(`${rowButtons} button(s) inside a row link`);
  const headings = (
    await page.locator(".ledger-row[aria-hidden='true']").first().innerText()
  )
    .replace(/\s+/g, " ")
    .trim();
  if (headings !== "Invoice Project Due Amount Status") {
    throw new Error(`the column labels read "${headings}"`);
  }
  if (headings === headings.toUpperCase()) {
    throw new Error("the column labels are still shouted in capitals");
  }

  for (const [name, w, h] of [["desktop", 1440, 900], ["mobile", 390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    await hideDevOverlay(page);
    await page.screenshot({ path: join(SHOTS, `invoices-${name}.png`), fullPage: true });
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    if (width > w) throw new Error(`${name}: scrollWidth ${width} wider than ${w}`);
    // On a phone the list keeps the number, the client, the amount and the
    // status — the headings and the columns they label are gone.
    if (w === 390) {
      const visibleHeadings = await page
        .locator(".ledger-row[aria-hidden='true']:visible")
        .count();
      if (visibleHeadings) throw new Error("the column labels are still on screen at 390px");
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  return `tabs ${JSON.stringify(counts)}, All = the others, every tab's rows match its count, ${late.invoiceNumber} overdue in the due colour`;
});
await dismissToasts(page);

await step(page, "the invoice page: the others beside it, and a Paid stamp once paid", async () => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { path: draftPath, number } = await createInvoice(page, {
    client: clientName,
    dueDate: "2027-01-31",
    lines: [{ description: "Stamp me", quantity: 1, unitPrice: "640" }],
  });
  paidInvoicePath = draftPath;
  await dismissToasts(page);
  await hideDevOverlay(page);

  // The list beside the invoice knows which one you are looking at, and a
  // row in it is a way to another.
  const aside = page.locator('aside[aria-label="Your invoices"]');
  if (!(await aside.isVisible())) throw new Error("no invoice list beside the invoice at 1440px");
  const currentRow = aside.locator('a[aria-current="page"]');
  if ((await currentRow.count()) !== 1) {
    throw new Error(`${await currentRow.count()} rows marked as the current one`);
  }
  if (!(await currentRow.innerText()).includes(number)) {
    throw new Error("the marked row is not this invoice");
  }
  const neighbour = aside.locator('a[href^="/invoices/"]:not([aria-current="page"])').first();
  const neighbourHref = await neighbour.getAttribute("href");
  await neighbour.click();
  await page.waitForURL(`**${neighbourHref}`, { timeout: 10000 });
  await openPage(page, `${WEB}${draftPath}`);
  await dismissToasts(page);

  // Draft -> sent -> paid, each offered only where it makes sense.
  if (await page.getByRole("button", { name: /^Mark as paid$/ }).count()) {
    throw new Error("a draft invoice offers 'Mark as paid'");
  }
  await page.getByRole("button", { name: /^Mark as sent$/ }).click();
  if (!/marked as sent/i.test(await toast(page))) throw new Error("no 'marked as sent' toast");
  await dismissToasts(page);
  await page.getByRole("button", { name: /^Mark as paid$/ }).click();
  if (!/marked as paid/i.test(await toast(page))) throw new Error("no 'marked as paid' toast");
  await dismissToasts(page);
  if (await page.getByRole("button", { name: /^Mark as (sent|paid)$/ }).count()) {
    throw new Error("a paid invoice still offers a status button");
  }

  // The stamp, on the document itself rather than in the page header. Only
  // one of the two is ever on screen — the angled one beside the total, or
  // the phone's at the foot of the invoice — so count what is drawn.
  const stamps = await stampsOn(page);
  if (stamps.length !== 1) {
    throw new Error(`${stamps.length} Paid stamps on the document, expected 1`);
  }
  if (!/deg|matrix/.test(stamps[0])) {
    throw new Error(`the stamp is not angled: ${stamps[0]}`);
  }
  const body = await page.evaluate(() => document.body.innerText);
  if (!body.includes("640.00 MAD")) throw new Error("the paid invoice lost its total");

  await page.screenshot({ path: join(SHOTS, "invoice-desktop.png"), fullPage: true });

  // On a phone: no list beside it, a back link instead, and the stamp still
  // somewhere on the document.
  await page.setViewportSize({ width: 390, height: 844 });
  await openPage(page, `${WEB}${draftPath}`);
  await dismissToasts(page);
  await hideDevOverlay(page);
  if (await page.locator('aside[aria-label="Your invoices"]').isVisible()) {
    throw new Error("the invoice list is still beside the invoice at 390px");
  }
  const back = page.getByRole("link", { name: /^Invoices$/ }).first();
  if (!(await back.isVisible())) throw new Error("no back link on the phone layout");
  if ((await stampsOn(page)).length !== 1) throw new Error("no Paid stamp at 390px");
  await page.screenshot({ path: join(SHOTS, "invoice-mobile.png"), fullPage: true });
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  if (width > 390) throw new Error(`the invoice page is ${width}px wide at 390px`);
  await page.setViewportSize({ width: 1440, height: 900 });

  return `${number}: list beside it with the current row marked, draft -> sent -> paid, stamped, 390px wide ${width}`;
});
await dismissToasts(page);

await step(page, "the print view is the invoice alone, and prints without its buttons", async () => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openPage(page, `${WEB}${paidInvoicePath}/print`);
  await dismissToasts(page);
  await hideDevOverlay(page);

  // No app around it: the route is outside the (dashboard) group, so there
  // is no top bar and no tab bar even on screen.
  const navs = await page.locator("nav").count();
  if (navs) throw new Error(`${navs} nav(s) on the print view`);
  const screenText = await page.evaluate(() => document.body.innerText);
  if (/Sign out/.test(screenText)) throw new Error("the print view carries the app's top bar");
  if (!/Print or save as PDF/.test(screenText)) {
    throw new Error("the print view has no 'Print or save as PDF' button");
  }
  await page.screenshot({ path: join(SHOTS, "invoice-print-desktop.png"), fullPage: true });

  // In print media the buttons are gone and the invoice is all that is left.
  await page.emulateMedia({ media: "print" });
  const onPaper = await page.evaluate(() => {
    const shown = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    return {
      controls: [...document.querySelectorAll("button, a")].filter(shown).length,
      navs: [...document.querySelectorAll("nav")].filter(shown).length,
      text: document.body.innerText.replace(/\s+/g, " "),
    };
  });
  if (onPaper.controls || onPaper.navs) {
    throw new Error(`${onPaper.controls} button(s) and ${onPaper.navs} nav(s) would print`);
  }
  if (!onPaper.text.includes("640.00 MAD") || !/Freelance Manager/.test(onPaper.text)) {
    throw new Error(`the printed page lost the invoice: "${onPaper.text.slice(0, 120)}"`);
  }

  // And it fits on one A4 page.
  let pdfNote = "PDF skipped (--headed)";
  if (!HEADED) {
    const pdf = await page.pdf({ format: "A4", printBackground: true });
    writeFileSync(join(SHOTS, "invoice.pdf"), pdf);
    const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    if (pages !== 1) throw new Error(`a normal invoice printed on ${pages} pages`);
    pdfNote = `PDF ${Math.round(pdf.length / 1024)}KB on 1 A4 page`;
  }
  await page.emulateMedia({ media: "screen" });

  await page.setViewportSize({ width: 390, height: 844 });
  await openPage(page, `${WEB}${paidInvoicePath}/print`);
  await dismissToasts(page);
  await hideDevOverlay(page);
  await page.screenshot({ path: join(SHOTS, "invoice-print-mobile.png"), fullPage: true });
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  if (width > 390) throw new Error(`the print view is ${width}px wide at 390px`);
  await page.setViewportSize({ width: 1440, height: 900 });

  return `no nav on screen or paper, nothing clickable in print media, ${pdfNote}, 390px wide ${width}`;
});
await dismissToasts(page);

// ---------------------------------------------------------------- 4.5
// The projects ledger: tabs that count what they hold, progress per row, a
// deadline that has passed shown in the due colour, and a client's page
// asking the API for only that client's projects.

await step(page, "projects: tab counts, progress bars and a late deadline", async () => {
  // A project whose end date has gone by, and one that is finished. The late
  // one must read as late; the finished one must not, whatever its dates.
  const lateTitle = `Late Project ${stamp}`;
  const doneTitle = `Done Project ${stamp}`;
  const past = new Date(Date.now() - 9 * 86400000).toISOString().slice(0, 10);

  const createProject = async (title, status, endDate) => {
    await openPage(page, `${WEB}/projects`);
    await dismissToasts(page);
    await newProjectButton(page).click();
    const panel = page.getByRole("dialog").first();
    await panel.waitFor({ state: "visible", timeout: 10000 });
    await panel.getByLabel("Title *", { exact: true }).fill(title);
    await panel.getByLabel("Client *", { exact: true }).selectOption({ label: clientName });
    await panel.getByLabel("Status", { exact: true }).selectOption(status);
    if (endDate) await panel.getByLabel("End date", { exact: true }).fill(endDate);
    await panel.getByRole("button", { name: /^Create project$/ }).click();
    if (!/created/i.test(await toast(page))) throw new Error(`${title} was not created`);
    await dismissToasts(page);
  };

  await createProject(lateTitle, "in_progress", past);
  await createProject(doneTitle, "completed", past);

  await openPage(page, `${WEB}/projects`);
  await dismissToasts(page);
  await hideDevOverlay(page);

  // Every tab says how many it holds, and All is the sum of the others.
  const tabs = page.getByRole("tab");
  const labels = await tabs.allInnerTexts();
  if (labels.length !== 5) throw new Error(`${labels.length} tabs, expected 5`);
  const countOf = (text) => {
    const m = text.replace(/\s+/g, " ").match(/(\d+)\s*$/);
    if (!m) throw new Error(`tab "${text}" shows no count`);
    return Number(m[1]);
  };
  const counts = Object.fromEntries(
    labels.map((t) => [t.replace(/\s*\d+\s*$/, "").trim(), countOf(t)]),
  );
  const summed = counts.Pending + counts["In progress"] + counts.Completed + counts.Cancelled;
  if (counts.All !== summed) {
    throw new Error(`All says ${counts.All} but the other tabs add to ${summed}`);
  }

  // And the count on a tab is the number of rows it actually shows.
  const rowCount = async () => page.locator('a[href^="/projects/"]').count();
  if ((await rowCount()) !== Math.min(counts.All, 20)) {
    throw new Error(`All shows ${await rowCount()} rows for a count of ${counts.All}`);
  }
  await page.getByRole("tab", { name: /^Completed/ }).click();
  await page.waitForTimeout(800);
  const completedRows = await rowCount();
  if (completedRows !== Math.min(counts.Completed, 20)) {
    throw new Error(`Completed shows ${completedRows} rows for a count of ${counts.Completed}`);
  }
  await page.getByRole("tab", { name: /^All/ }).click();
  await page.waitForTimeout(800);

  // The late project's dates are in the due colour; the completed one's are not.
  const dateColour = async (title) =>
    page
      .locator('a[href^="/projects/"]', { hasText: title })
      .first()
      .locator("span.num")
      .first()
      .evaluate((el) => getComputedStyle(el).color);
  const lateColour = await dateColour(lateTitle);
  const doneColour = await dateColour(doneTitle);
  // --color-due is #9a4512.
  if (lateColour !== "rgb(154, 69, 18)") {
    throw new Error(`the late project's dates are ${lateColour}, not the due colour`);
  }
  if (doneColour === "rgb(154, 69, 18)") {
    throw new Error("a completed project's dates are shown as late");
  }

  // The run's own project has 21 tasks, 1 of them done: the row says so.
  const progress = await page
    .locator('a[href^="/projects/"]', { hasText: projectTitle })
    .first()
    .innerText();
  if (!/\d+ of \d+/.test(progress)) {
    throw new Error(`no task progress in the row: "${progress.replace(/\s+/g, " ")}"`);
  }

  // Rows are links and nothing else — no View/Edit/Delete competing with them.
  const rowButtons = await page
    .locator('a[href^="/projects/"] button')
    .count();
  if (rowButtons) throw new Error(`${rowButtons} button(s) inside a row link`);

  for (const [name, w, h] of [["desktop", 1440, 900], ["mobile", 390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    await hideDevOverlay(page);
    await page.screenshot({ path: join(SHOTS, `projects-${name}.png`), fullPage: true });
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    if (width > w) throw new Error(`${name}: scrollWidth ${width} wider than ${w}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  return `tabs ${JSON.stringify(counts)}, All = the others, rows match the count, late project in the due colour, progress "${progress.match(/\d+ of \d+/)[0]}"`;
});
await dismissToasts(page);

await step(page, "an empty tab says so instead of showing nothing", async () => {
  await openPage(page, `${WEB}/projects`);
  await dismissToasts(page);
  await page.getByRole("tab", { name: /^Cancelled/ }).click();
  await page.waitForTimeout(800);
  const body = await page.evaluate(() => document.body.innerText);
  if (!/No cancelled projects/i.test(body)) {
    throw new Error(`the empty Cancelled tab says: "${body.replace(/\s+/g, " ").slice(0, 160)}"`);
  }
  await page.getByRole("button", { name: /^Show all projects$/ }).click();
  await page.waitForTimeout(800);
  if (!(await page.locator('a[href^="/projects/"]').count())) {
    throw new Error("Show all projects did not bring the rows back");
  }
  return '"No cancelled projects" with a way back to All';
});
await dismissToasts(page);

// ---------------------------------------------------------------- 4.4
// The clients ledger: search by company, the side panel, the client page and
// "New project" arriving with the client already chosen.

await step(page, "clients: search, side panel, client page and New project", async () => {
  const company = `Atlas Cafe ${stamp}`;
  const owner = `Salma Bennani ${stamp}`;

  // 1. The side panel adds a client, company and all.
  await openPage(page, `${WEB}/clients`);
  await dismissToasts(page);
  const added = await addClient(page, {
    "Full name *": owner,
    Company: company,
    Email: `salma${stamp}@atlascafe.ma`,
    Phone: "+212 661 204 118",
  });
  if (!/added/i.test(added)) throw new Error(`adding said: "${added || "(none)"}"`);
  await dismissToasts(page);

  // 2. Search finds them by company name, and nothing else.
  const box = page.getByLabel("Search clients");
  await box.fill(company);
  // The box waits 300ms before asking the API, so the unfiltered rows are
  // still on screen for a moment: wait for the list to actually narrow.
  await page.waitForFunction(
    () => document.querySelectorAll('a[href^="/clients/"]').length === 1,
    undefined,
    { timeout: 10000 },
  );
  await clientRowFor(page, owner).waitFor({ state: "visible", timeout: 10000 });
  const rowText = (await clientRowFor(page, owner).innerText()).replace(/\s+/g, " ");
  if (!rowText.includes(company)) throw new Error(`the row does not show the company: "${rowText}"`);

  // A search that matches nothing says so, in the words of the search.
  await box.fill(`no-such-client-${stamp}`);
  await page.getByText(`No clients match`, { exact: false }).waitFor({ timeout: 10000 });
  const emptyText = (await page.locator("body").innerText()).replace(/\s+/g, " ");
  if (!emptyText.includes(`No clients match “no-such-client-${stamp}”`)) {
    throw new Error(`the empty state does not quote the search: "${emptyText.slice(0, 200)}"`);
  }
  await page.getByRole("button", { name: /^Clear search$/ }).click();
  await clientRowFor(page, clientName).waitFor({ state: "visible", timeout: 10000 });

  // 3. The panel edits too: the company changes and the row follows.
  clientPath = await openClientPage(page, owner);
  await page.getByRole("button", { name: /^Edit$/ }).click();
  const panel = await clientPanel(page);
  await panel.getByLabel("Company", { exact: true }).fill(`${company} SARL`);
  await panel.getByRole("button", { name: /^Save changes$/ }).click();
  const saved = await toast(page);
  if (!/updated/i.test(saved)) throw new Error(`saving said: "${saved || "(none)"}"`);
  await dismissToasts(page);
  await page.getByText(`${company} SARL`).first().waitFor({ timeout: 10000 });

  // 4. The client page lists their projects — give them one first.
  const theirProject = `Atlas Site ${stamp}`;
  await openPage(page, `${WEB}/projects`);
  await dismissToasts(page);
  await newProjectButton(page).click();
  await page.getByLabel("Title *", { exact: true }).fill(theirProject);
  await page.getByLabel("Client *", { exact: true }).selectOption({ label: owner });
  await page.getByRole("button", { name: /^Create project$/ }).click();
  if (!/created/i.test(await toast(page))) throw new Error("their project was not created");
  await dismissToasts(page);

  await openPage(page, `${WEB}${clientPath}`);
  await dismissToasts(page);
  const projects = page.locator("section").filter({ has: page.getByRole("heading", { name: /^Projects/ }) });
  await projects.getByRole("link", { name: new RegExp(theirProject.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).waitFor({ timeout: 10000 });
  const pageText = (await page.locator("body").innerText()).replace(/\s+/g, " ");
  for (const heading of ["Contact", "Projects", "Invoices", "Paid", "Still owed"]) {
    if (!pageText.includes(heading)) throw new Error(`the client page has no "${heading}"`);
  }
  if (pageText.includes("$")) throw new Error("the client page still shows a dollar sign");
  if (!/\d+\.\d{2} MAD/.test(pageText)) throw new Error("the client page shows no MAD total");

  // 5. "New project" there opens the form with this client already chosen.
  await projects.getByRole("link", { name: /^New project$/ }).click();
  await page.waitForURL(/\/projects\?client=[0-9a-f-]{36}$/, { timeout: 10000 });
  const select = page.getByLabel("Client *", { exact: true });
  await select.waitFor({ state: "visible", timeout: 10000 });
  await page.waitForFunction(
    (expected) =>
      [...document.querySelectorAll("select")].some(
        (el) => el.selectedOptions[0]?.textContent?.trim() === expected,
      ),
    owner,
    { timeout: 10000 },
  );
  const chosen = await select.evaluate((el) => el.selectedOptions[0]?.textContent?.trim());
  if (chosen !== owner) throw new Error(`the form opened on "${chosen}", not "${owner}"`);
  await page.getByRole("button", { name: /^Cancel$/ }).click();

  // 6. Both viewports, with the search box in use so the shots show the design.
  await openPage(page, `${WEB}/clients`);
  await dismissToasts(page);
  await hideDevOverlay(page);
  const widths = [];
  for (const [name, w, h] of [["desktop", 1440, 900], ["mobile", 390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    await hideDevOverlay(page);
    await page.screenshot({ path: join(SHOTS, `clients-${name}.png`), fullPage: true });
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    if (width > w) throw new Error(`${name}: scrollWidth ${width} wider than ${w}`);
    widths.push(`${name} ${width}`);

    // And the panel itself at this size: full screen on a phone, a column on
    // the desktop, with the first field focused either way.
    await page.getByRole("button", { name: "Add client", exact: true }).click();
    const open = await clientPanel(page);
    const box2 = await open.boundingBox();
    if (w < 640 && Math.round(box2.width) < w - 1) {
      throw new Error(`the phone panel is ${Math.round(box2.width)}px of ${w}`);
    }
    if (w >= 640 && box2.width > w / 2) {
      throw new Error(`the desktop panel takes ${Math.round(box2.width)}px of ${w}`);
    }
    const focused = await page.evaluate(() => document.activeElement?.tagName);
    if (focused !== "INPUT") throw new Error(`focus went to ${focused}, not the first field`);
    await page.screenshot({ path: join(SHOTS, `clients-panel-${name}.png`), fullPage: true });
    await page.keyboard.press("Escape");
    await open.waitFor({ state: "detached", timeout: 5000 });
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  return `search by company narrowed 3 rows to 1, panel added and edited, client page lists their project, New project preselects "${owner}"; ${widths.join(", ")}`;
});
await dismissToasts(page);

// A neutral status pill has to look like a pill: `ledger` on `ledger` made
// "Draft" disappear, so it is drawn with a `rule` outline on `paper` now.
// The client page's own lists, now that 4.4 has recorded where it is.
await step(page, "a client's page asks the API for only their projects", async () => {
  // Watch the request the page makes: filtering in the browser is what 4.5
  // replaced, and the only way to tell from the outside is the URL.
  const asked = [];
  const listen = (req) => {
    const url = req.url();
    if (/\/(projects|invoices)\?/.test(url)) asked.push(url);
  };
  page.on("request", listen);
  await openPage(page, `${WEB}${clientPath}`);
  await dismissToasts(page);
  page.off("request", listen);

  const filtered = asked.filter((u) => u.includes("clientId="));
  if (filtered.length < 2) {
    throw new Error(`the page asked for ${asked.length} list(s), ${filtered.length} by clientId`);
  }

  // And what it shows is only that client's work.
  const section = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: /^Projects/ }) });
  const shown = await section.locator('a[href^="/projects/"]').allInnerTexts();
  if (shown.some((t) => t.includes(projectTitle))) {
    throw new Error("another client's project is listed on this client's page");
  }
  return `${filtered.length} list requests carried clientId, ${shown.length} project(s) shown`;
});
await dismissToasts(page);

await step(page, "a neutral status pill is visible wherever it appears", async () => {
  // Scope each lookup: "Draft" and "To do" are filter tabs and <option>s on
  // these pages too, and a tab is not the thing under test.
  const places = [
    ["invoices list", `${WEB}/invoices`, 'a.ledger-row[href^="/invoices/"]', "Draft"],
    ["dashboard", `${WEB}/dashboard`, "section:has-text('Recent invoices')", "Draft"],
    // Not the project's tasks: 4.6 replaced their status pill with a tick
    // box, so there is no neutral pill left on that page to check.
    ["projects list", `${WEB}/projects`, 'a.ledger-row[href^="/projects/"]', "Pending"],
  ];

  const seen = [];
  for (const [where, url, scope, label] of places) {
    await openPage(page, url);
    await dismissToasts(page);
    await hideDevOverlay(page);
    const pill = page.locator(scope).getByText(label, { exact: true }).first();
    if (!(await pill.count())) continue; // nothing neutral on screen here
    await pill.waitFor({ state: "visible", timeout: 10000 });
    const style = await pill.evaluate((el) => {
      const s = getComputedStyle(el);
      const behind = getComputedStyle(el.closest("tr, li, a, div"));
      return {
        background: s.backgroundColor,
        width: s.borderTopWidth,
        borderColor: s.borderTopColor,
        behind: behind.backgroundColor,
      };
    });
    if (parseFloat(style.width) < 1) {
      throw new Error(`${where}: the "${label}" pill has no border: ${JSON.stringify(style)}`);
    }
    if (style.background === style.behind && style.borderColor === style.background) {
      throw new Error(`${where}: the "${label}" pill is invisible: ${JSON.stringify(style)}`);
    }
    seen.push(`${where} "${label}" ${style.background} + ${style.width} ${style.borderColor}`);
  }
  if (seen.length < 2) {
    throw new Error(`only ${seen.length} neutral pill(s) found to check`);
  }
  return seen.join("; ");
});
await dismissToasts(page);

await step(page, "a brand-new account sees the empty state", async () => {
  // A second account of its own: no clients, no projects, no invoices. The
  // account is registered through the API and its token used directly — this
  // step is about the empty dashboard, not about the sign-in form, and the
  // form's budget belongs to the last step.
  const fresh = {
    fullName: "Fresh Start",
    email: `fresh${stamp}@example.com`,
    password: "flowpass1",
  };
  const context2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page2 = await context2.newPage();
  try {
    await registerSession(context2, page2, fresh);
    await page2.goto(`${WEB}/dashboard`, { waitUntil: "networkidle" });
    await page2.waitForURL(/\/dashboard/, { timeout: 15000 });

    const cta = page2.getByRole("link", { name: "Add your first client" });
    await cta.waitFor({ state: "visible", timeout: 10000 });
    const body = await page2.evaluate(() => document.body.innerText);
    if (body.includes("Needs attention")) {
      throw new Error("the empty state still shows the attention panel");
    }
    await cta.click();
    await page2.waitForURL(/\/clients/, { timeout: 10000 });
    return `empty state with a working "Add your first client", no panels`;
  } finally {
    await context2.close();
  }
}, { expected: /Failed to load resource.*429/i });
await dismissToasts(page);

// ----------------------------------------------------------------- 5.4
// Each invoice keeps the currency it was made in. Its own account, so the
// setting never moves anything the other steps look at.

/** A second account in its own browser context, plus fetch with its token. */
async function secondAccount(name) {
  const account = { fullName: name, email: `${name.toLowerCase().replace(/\W+/g, "")}${stamp}@example.com`, password: "flowpass1" };
  const ctx = await browser.newContext({ viewport: DESKTOP_VIEW });
  const pg = await ctx.newPage();
  const token = await registerSession(ctx, pg, account);
  const call = async (method, path, body, auth = token) => {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth}` },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, data: text ? JSON.parse(text) : null };
  };
  return { account, ctx, pg, token, call };
}
const DESKTOP_VIEW = { width: 1440, height: 900 };
const bodyText = (pg) => pg.evaluate(() => document.body.innerText.replace(/\s+/g, " "));

await step(page, "currency: a new setting changes new invoices, never old ones", async () => {
  const { ctx, pg, call } = await secondAccount("Currency Check");
  try {
    // Before the change: a client, a project and a sent invoice, all MAD.
    const client = (await call("POST", "/clients", { fullName: "Riad Currency" })).data;
    const project = (await call("POST", "/projects", { title: "Riad site", clientId: client.id })).data;
    const old = (await call("POST", "/invoices", {
      clientId: client.id, projectId: project.id, dueDate: "2099-01-31", status: "sent",
      items: [{ description: "Design", quantity: 1, unitPrice: 100 }],
    })).data;
    if (old.currency !== "MAD") throw new Error(`the first invoice is in ${old.currency}, not MAD`);

    // Change the setting on the settings page.
    await openPage(pg, `${WEB}/settings`);
    await chooseOption(pg.getByLabel("Default currency *", { exact: true }), "EUR — Euro");
    await pg.getByRole("button", { name: "Save currency", exact: true }).click();
    const said = await toast(pg);
    if (!/EUR/.test(said)) throw new Error(`saving the currency said "${said}"`);

    // The old invoice, its print view and its project read as before.
    await openPage(pg, `${WEB}/invoices/${old.id}`);
    await invoiceNumberOn(pg);
    let text = await bodyText(pg);
    if (!text.includes("100.00 MAD") || text.includes("EUR")) {
      throw new Error(`the old invoice no longer reads in MAD only: ${text.slice(0, 200)}`);
    }
    await openPage(pg, `${WEB}/invoices/${old.id}/print`);
    text = await bodyText(pg);
    if (!text.includes("100.00 MAD") || text.includes("EUR")) throw new Error("the old print view changed currency");

    // A new invoice without a project starts in EUR, from the editor itself.
    await openPage(pg, `${WEB}/invoices/new`);
    const cur = pg.getByLabel("Currency", { exact: true });
    if ((await cur.inputValue()) !== "EUR") throw new Error(`a new invoice starts in ${await cur.inputValue()}`);
    // ...and on the MAD project it follows the project.
    await chooseOption(pg.getByLabel("Client *", { exact: true }), "Riad Currency");
    await chooseOption(pg.getByLabel("Project", { exact: true }), "Riad site");
    if ((await cur.inputValue()) !== "MAD") throw new Error("an invoice on a MAD project does not start in MAD");
    await chooseOption(pg.getByLabel("Project", { exact: true }), "No project");
    await fillInvoiceLines(pg, [{ description: "Hosting", quantity: 1, unitPrice: 40 }]);
    if ((await liveTotal(pg)).trim() !== "40.00 EUR") throw new Error(`the live total reads ${await liveTotal(pg)}`);
    await pg.getByRole("button", { name: "Save and mark as sent", exact: true }).click();
    await pg.waitForURL(/\/invoices\/[0-9a-f-]{36}$/, { timeout: 15000 });
    const eurPath = new URL(pg.url()).pathname;
    await invoiceNumberOn(pg);
    await pg.getByText("40.00 EUR").first().waitFor({ timeout: 10000 }).catch(() => {});
    text = await bodyText(pg);
    if (!text.includes("40.00 EUR")) throw new Error("the new invoice does not read 40.00 EUR");

    // Once sent, its currency is fixed in the editor.
    await openPage(pg, `${WEB}${eurPath}/edit`);
    if (!(await pg.getByLabel("Currency", { exact: true }).isDisabled())) {
      throw new Error("a sent invoice's currency can still be changed");
    }

    // Totals across currencies are listed per currency, never added.
    await openPage(pg, `${WEB}/dashboard`);
    const owedTile = pg.locator("dl > div").filter({ has: pg.getByText("Still owed", { exact: true }) });
    const owed = (await owedTile.innerText()).replace(/\s+/g, " ");
    if (!owed.includes("100.00 MAD") || !owed.includes("40.00 EUR") || owed.includes("140.00")) {
      throw new Error(`dashboard "Still owed" reads "${owed}"`);
    }
    await openPage(pg, `${WEB}/clients`);
    const row = (await bodyText(pg));
    if (!row.includes("100.00 MAD") || !row.includes("40.00 EUR")) throw new Error(`the clients list reads ${row.slice(0, 200)}`);

    return `setting MAD -> EUR; old invoice and print still 100.00 MAD; new invoice 40.00 EUR (MAD when on the MAD project), fixed once sent; dashboard and clients list show "${owed}"`;
  } finally {
    await ctx.close();
  }
});
await dismissToasts(page);

await step(page, "settings: a new name shows at once, a new password keeps this session", async () => {
  const { account, ctx, pg, token, call } = await secondAccount("Settings Check");
  try {
    await openPage(pg, `${WEB}/settings`);
    await field(pg, "Full name").fill("Settings Renamed");
    await pg.getByRole("button", { name: "Save name", exact: true }).click();
    await pg.getByRole("banner").getByText("Settings Renamed").waitFor({ timeout: 6000 });
    await dismissToasts(pg);

    await field(pg, "Current password").fill(account.password);
    await field(pg, "New password").fill("brand-new-pass");
    await field(pg, "Repeat the new password").fill("brand-new-pass");
    await pg.getByRole("button", { name: "Change password", exact: true }).click();
    const said = await toast(pg);
    if (!/Password changed/.test(said)) throw new Error(`changing the password said "${said}"`);

    // This browser is still signed in, on the new token...
    await openPage(pg, `${WEB}/dashboard`);
    if (!/\/dashboard$/.test(new URL(pg.url()).pathname)) throw new Error(`after the change /dashboard went to ${pg.url()}`);
    const fresh = await pg.evaluate(() => localStorage.getItem("token"));
    if (fresh === token) throw new Error("the stored token did not change");
    const cookie = (await ctx.cookies()).find((c) => c.name === "token")?.value;
    if (cookie !== fresh) throw new Error("the cookie and localStorage hold different tokens");
    // ...and the token from before the change is refused.
    const before = await call("GET", "/auth/me");
    const after = await call("GET", "/auth/me", null, fresh);
    if (before.status !== 401 || after.status !== 200) {
      throw new Error(`old token ${before.status}, new token ${after.status}`);
    }
    return "name in the top bar at once; after the password change the page stays signed in on a new token (cookie and localStorage agree), the old token gets 401";
  } finally {
    await ctx.close();
  }
});
await dismissToasts(page);

// ----------------------------------------------------------------- 5.5
// A paid invoice is locked; "Mark as unpaid" is the one way back.

await step(page, "a paid invoice is locked: no Edit or Delete, and Mark as unpaid asks first", async () => {
  const { ctx, pg, call } = await secondAccount("Lock Check");
  try {
    const client = (await call("POST", "/clients", { fullName: "Dar Locked" })).data;
    const project = (await call("POST", "/projects", { title: "Locked site", clientId: client.id })).data;
    const inv = (await call("POST", "/invoices", {
      clientId: client.id, projectId: project.id, dueDate: "2099-01-31", status: "sent",
      items: [{ description: "Build", quantity: 1, unitPrice: 300 }],
    })).data;
    const header = pg.locator("main").first();
    const editLink = () => header.getByRole("link", { name: "Edit", exact: true });
    const deleteButton = () => header.getByRole("button", { name: "Delete", exact: true });
    const unpaidButton = () => header.getByRole("button", { name: "Mark as unpaid", exact: true });

    // Sent: editable, and the editor says the client may have this version.
    await openPage(pg, `${WEB}/invoices/${inv.id}/edit`);
    await pg.getByRole("note").filter({ hasText: "already been sent" }).waitFor({ timeout: 10000 });

    // Paid from the page: Edit and Delete go, Mark as unpaid comes.
    await openPage(pg, `${WEB}/invoices/${inv.id}`);
    await invoiceNumberOn(pg);
    if (!(await editLink().count()) || !(await deleteButton().count())) throw new Error("a sent invoice has no Edit or Delete");
    await header.getByRole("button", { name: "Mark as paid", exact: true }).click();
    await unpaidButton().waitFor({ timeout: 10000 });
    if (await editLink().count()) throw new Error("a paid invoice still offers Edit");
    if (await deleteButton().count()) throw new Error("a paid invoice still offers Delete");

    // The edit address, typed in, explains instead of opening the editor.
    await openPage(pg, `${WEB}/invoices/${inv.id}/edit`);
    await pg.getByRole("heading", { name: /is paid and locked/ }).waitFor({ timeout: 10000 });
    if (await pg.getByRole("button", { name: "Save changes" }).count()) throw new Error("the locked edit page still has Save changes");

    // Its client and its project explain why they can't be deleted.
    for (const [path, title] of [[`/clients/${client.id}`, "This client can't be deleted"], [`/projects/${project.id}`, "This project can't be deleted"]]) {
      await openPage(pg, `${WEB}${path}`);
      await pg.getByRole("heading", { level: 1 }).waitFor({ timeout: 10000 });
      await header.getByRole("button", { name: "Delete", exact: true }).first().click();
      const dialog = pg.getByRole("dialog");
      await dialog.getByText(title).waitFor({ timeout: 5000 });
      if (await dialog.getByRole("button", { name: "Delete" }).count()) throw new Error(`${title}, yet the dialog offers Delete`);
      await dialog.getByRole("button", { name: "Close", exact: true }).click();
      await dialog.waitFor({ state: "detached", timeout: 5000 });
    }

    // Mark as unpaid: Cancel keeps it paid, confirming makes it sent again.
    await openPage(pg, `${WEB}/invoices/${inv.id}`);
    await unpaidButton().click();
    let dialog = pg.getByRole("dialog");
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    if ((await call("GET", `/invoices/${inv.id}`)).data.status !== "paid") throw new Error("Cancel changed the status");
    await unpaidButton().click();
    dialog = pg.getByRole("dialog");
    await dialog.getByRole("button", { name: "Mark as unpaid", exact: true }).click();
    await editLink().waitFor({ timeout: 10000 });
    const said = await toast(pg);
    if ((await call("GET", `/invoices/${inv.id}`)).data.status !== "sent") throw new Error("Mark as unpaid did not make it sent");
    if (!(await deleteButton().count())) throw new Error("Delete did not come back");

    // Past its due date, the way back lands on overdue.
    const late = (await call("POST", "/invoices", {
      clientId: client.id, dueDate: "2020-01-31", status: "paid",
      items: [{ description: "Old job", quantity: 1, unitPrice: 50 }],
    })).data;
    await openPage(pg, `${WEB}/invoices/${late.id}`);
    await unpaidButton().click();
    await pg.getByRole("dialog").getByRole("button", { name: "Mark as unpaid", exact: true }).click();
    await editLink().waitFor({ timeout: 10000 });
    const lateStatus = (await call("GET", `/invoices/${late.id}`)).data.status;
    if (lateStatus !== "overdue") throw new Error(`a late invoice marked as unpaid is ${lateStatus}`);

    return `sent: editable with the note; paid: no Edit/Delete, edit URL explains, client and project explain; unpaid: Cancel keeps paid, confirm -> sent ("${said}"), past due -> overdue`;
  } finally {
    await ctx.close();
  }
});
await dismissToasts(page);

// ------------------------------------------------------------ 3.4 and 4.2
// Phones: nothing may scroll sideways at 390px, and the tab bar replaces the
// navigation that the top bar carries from `md` up.

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

/**
 * Next's dev-only route indicator lives in a <nextjs-portal> that covers a
 * corner of the viewport and swallows clicks meant for whatever is underneath
 * (on a phone viewport, a tab). next.config.ts moves it out of the tab bar,
 * but a production build has no portal at all, so drop it either way rather
 * than letting a dev-server artifact decide whether the app works.
 */
async function hideDevOverlay(page) {
  await page
    .evaluate(() => {
      document.querySelectorAll("nextjs-portal").forEach((n) => n.remove());
    })
    .catch(() => {});
}

/** The tab bar is the only `nav` the phone layout leaves visible. */
const bottomTabs = (p) => p.locator('nav[aria-label="App"]:visible');

await step(page, "phones: every signed-in page fits 390px", async () => {
  await page.setViewportSize(PHONE);
  const pages = [
    ["dashboard", `${WEB}/dashboard`],
    ["clients", `${WEB}/clients`],
    ["client", `${WEB}${clientPath}`],
    ["projects", `${WEB}/projects`],
    ["project", `${WEB}${projectPath}`],
    ["invoices", `${WEB}/invoices`],
    ["invoice", `${WEB}${invoicePath}`],
    ["settings", `${WEB}/settings`],
  ];

  const widths = [];
  for (const [name, url] of pages) {
    // An earlier step that failed never recorded its path; skip rather than
    // reporting "invalid URL" here and hiding the real failure.
    if (url.includes("null")) {
      widths.push(`${name} (no path)`);
      continue;
    }
    await openPage(page, url);
    await dismissToasts(page);
    await hideDevOverlay(page);
    await page.screenshot({
      path: join(SHOTS, `mobile-${name}.png`),
      fullPage: true,
    });
    const width = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    if (width > PHONE.width) {
      throw new Error(`${name}: scrollWidth ${width}px wider than 390px`);
    }
    widths.push(`${name} ${width}`);
  }
  return widths.join(", ") + " (all <= 390)";
});
await dismissToasts(page);

await step(page, "phones: the bottom tabs are visible, big enough and work", async () => {
  await openPage(page, `${WEB}${projectPath}`);
  await dismissToasts(page);
  await hideDevOverlay(page);

  const tabs = bottomTabs(page).locator("a");
  const count = await tabs.count();
  if (count !== 4) throw new Error(`${count} tabs visible, expected 4`);

  // Touch targets, and content that the fixed bar must not cover.
  const sizes = [];
  for (let i = 0; i < count; i += 1) {
    const box = await tabs.nth(i).boundingBox();
    if (!box || box.height < 44) {
      throw new Error(`tab ${i + 1} is ${box ? Math.round(box.height) : 0}px tall, needs 44`);
    }
    sizes.push(Math.round(box.height));
  }
  const clearance = await page.evaluate(() => {
    const main = document.querySelector("main");
    const nav = [...document.querySelectorAll('nav[aria-label="App"]')].find(
      (n) => n.getBoundingClientRect().height > 0,
    );
    return {
      padding: parseFloat(getComputedStyle(main).paddingBottom),
      barHeight: nav.getBoundingClientRect().height,
    };
  });
  if (clearance.padding < clearance.barHeight) {
    throw new Error(
      `the page leaves ${Math.round(clearance.padding)}px under a ${Math.round(clearance.barHeight)}px tab bar`,
    );
  }

  // The project page sits under Projects, and the tabs navigate.
  const current = await bottomTabs(page)
    .locator('a[aria-current="page"]')
    .innerText();
  if (current.trim() !== "Projects") {
    throw new Error(`the marked tab is "${current.trim()}", not "Projects"`);
  }
  // Tap by href, and say where we ended up if the tab never becomes
  // clickable — a bare "click timed out" hides the usual cause, which is the
  // page having navigated away (a 401 redirect) so there is no tab bar left.
  const tap = async (href, expected) => {
    await hideDevOverlay(page);
    const tab = bottomTabs(page).locator(`a[href="${href}"]`);
    try {
      await tab.click({ timeout: 10000 });
      await page.waitForURL(expected, { timeout: 10000 });
    } catch (err) {
      const where = new URL(page.url()).pathname;
      const bars = await page.locator('nav[aria-label="App"]').count();
      throw new Error(
        `tapping ${href} failed on ${where} (${bars} nav(s) in the DOM): ${String(err.message ?? err).split("\n")[0]}`,
      );
    }
  };
  await tap("/clients", /\/clients/);
  await tap("/dashboard", /\/dashboard/);

  return `4 tabs ${sizes.join("/")}px tall, ${Math.round(clearance.padding)}px clear of a ${Math.round(clearance.barHeight)}px bar, Projects marked, tabs navigate`;
});
await dismissToasts(page);
await page.setViewportSize(DESKTOP);

// ---------------------------------------------------------------- 3.1
// Expired sign-in must not bounce between /login and /dashboard.

await step(page, "signed out: /dashboard asks for a sign-in, the landing page does not", async () => {
  // Start from a genuinely empty session, so this checks proxy.ts
  // itself rather than the 401 handler.
  await context.clearCookies();
  await page.goto(`${WEB}/login`, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.clear());

  await page.goto(`${WEB}/dashboard`, { waitUntil: "domcontentloaded" });
  let path = new URL(page.url()).pathname;
  if (path !== "/login") throw new Error(`/dashboard went to ${path}, not /login`);

  // The landing page is public: being signed out must not hide it.
  await page.goto(`${WEB}/`, { waitUntil: "domcontentloaded" });
  path = new URL(page.url()).pathname;
  if (path !== "/") throw new Error(`/ went to ${path} while signed out`);

  // And /login stays put when there is no token cookie to bounce on.
  await page.goto(`${WEB}/login`, { waitUntil: "domcontentloaded" });
  path = new URL(page.url()).pathname;
  if (path !== "/login") throw new Error(`/login went to ${path} with no cookie`);
  return "/dashboard -> /login, / stays, /login stays";
});
await dismissToasts(page);

await step(page, "expired session: a stale token lands on /login once", async () => {
  // Plant a token that the API will reject, in both places the app reads.
  await page.goto(`${WEB}/login`, { waitUntil: "networkidle" });
  await page.evaluate(() => {
    localStorage.setItem("token", "not-a-real-token");
    localStorage.setItem("user", JSON.stringify({ id: "x", email: "x@x.com", fullName: "Stale" }));
  });
  await context.addCookies([
    { name: "token", value: "not-a-real-token", url: WEB },
  ]);

  let loads = 0;
  const countLoad = () => { loads += 1; };
  page.on("load", countLoad);
  const startedAt = Date.now();

  await page.goto(`${WEB}/dashboard`);
  // Settle: the 401 handler clears the session and sends us to /login.
  await page.waitForURL(/\/login/, { timeout: 5000 });
  await page.waitForTimeout(1500); // would catch a second bounce
  const elapsed = Date.now() - startedAt;
  page.off("load", countLoad);

  const path = new URL(page.url()).pathname;
  if (path !== "/login") throw new Error(`ended on ${path}, not /login`);
  if (loads > 2) throw new Error(`took ${loads} page loads (max 2)`);
  if (elapsed > 5000) throw new Error(`took ${elapsed}ms (max 5000)`);

  const cookie = await tokenCookie(context);
  if (cookie && cookie.value) throw new Error(`token cookie survived: "${cookie.value}"`);
  const stored = await page.evaluate(() => ({
    token: localStorage.getItem("token"),
    user: localStorage.getItem("user"),
  }));
  if (stored.token || stored.user) throw new Error(`localStorage survived: ${JSON.stringify(stored)}`);

  return `${loads} page load(s) in ${elapsed}ms, cookie and localStorage cleared`;
}, { expected: /Failed to load resource.*401/i });
await dismissToasts(page);

await step(page, `attempt ${AUTH_LIMIT + 1} in a minute shows the rate-limit message`, async () => {
  // This step has to spend the whole sign-in budget, so it runs last and
  // wants a clear window. The three earlier form sign-ins were minutes ago
  // by now, so there is normally nothing to wait for — but check rather than
  // assume, and wait only as long as the window actually needs.
  const probe = async () => {
    const res = await fetch(`${API}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: `probe${Date.now()}@example.com`, password: "x" }),
    }).catch(() => null);
    return res?.status ?? 0;
  };
  // One probe costs one attempt, so only probe when it might be needed, and
  // account for it below.
  let spentByProbe = 0;
  if ((await probe()) === 429) {
    process.stdout.write("      (sign-in window not clear yet");
    for (let waited = 0; waited < 70000; waited += 5000) {
      await wait(5000);
      process.stdout.write(".");
      if ((await probe()) !== 429) break;
    }
    console.log(" clear)");
    spentByProbe = 1;
  } else {
    spentByProbe = 1;
  }

  await page.goto(`${WEB}/login`, { waitUntil: "networkidle" });

  // Reload before each attempt: every API error toast shares one id (so the
  // interceptor and the page can't stack two copies), which means a repeat of
  // the same message updates the toast already on screen instead of adding a
  // new one. A fresh page gives each attempt its own toast to read.
  const attempt = async () => {
    await page.goto(`${WEB}/login`, { waitUntil: "networkidle" });
    await field(page, "Email").fill(user.email);
    await field(page, "Password").fill("definitely-wrong");
    await page.getByRole("button", { name: /^sign in$/i }).click();
    return await formAlert(page);
  };

  // Spend the middle of the budget straight against the API. Driving the
  // form 49 times would take two minutes and prove nothing the API call
  // does not; the form is what the last two attempts are for, because the
  // message a person reads is the thing under test.
  const viaApi = AUTH_LIMIT - spentByProbe - 1;
  for (let n = 1; n <= viaApi; n += 1) {
    const status = await probe();
    if (status === 429) {
      throw new Error(
        `rate limited on attempt ${n + spentByProbe}, before ${AUTH_LIMIT + 1}`,
      );
    }
    if (status !== 401) {
      throw new Error(`attempt ${n + spentByProbe} answered ${status}, expected 401`);
    }
  }

  // Attempt number AUTH_LIMIT: the last one that should get through.
  const last = await attempt();
  if (/too many attempts/i.test(last)) {
    throw new Error(`attempt ${AUTH_LIMIT} was already blocked: "${last}"`);
  }
  if (!/invalid/i.test(last)) {
    throw new Error(`attempt ${AUTH_LIMIT} said "${last || "(none)"}"`);
  }

  // And one more, which must not.
  const blocked = await attempt();
  if (!/^Too many attempts\. Please wait a minute and try again\.$/.test(blocked)) {
    throw new Error(`attempt ${AUTH_LIMIT + 1} said "${blocked || "(none)"}"`);
  }
  if (new URL(page.url()).pathname !== "/login") {
    throw new Error(`navigated to ${new URL(page.url()).pathname}`);
  }
  return `${AUTH_LIMIT} attempts allowed (${viaApi} via the API, then "Invalid credentials" in the form), attempt ${AUTH_LIMIT + 1}: "${blocked}"`;
}, { expected: /Failed to load resource.*(401|429)/i });

await browser.close();

const failed = results.filter((r) => !r.pass);
console.log(`\n==== ${results.length - failed.length}/${results.length} steps passed ====`);
console.log(`screenshots: ${SHOTS}`);
const unexpected = consoleErrors.filter(
  (e) => !/Failed to load resource.*(401|404|409|429)/i.test(e),
);
if (unexpected.length) {
  console.log(`\n${unexpected.length} unexpected console error(s):`);
  [...new Set(unexpected)].slice(0, 10).forEach((e) => console.log("  - " + e.slice(0, 200)));
}
if (failed.length || unexpected.length) process.exit(1);
