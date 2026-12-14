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
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// playwright lives in frontend/node_modules
const require = createRequire(new URL("../frontend/package.json", import.meta.url));
const { chromium } = require("playwright");

const WEB = process.argv.find((a) => a.startsWith("http")) ?? "http://localhost:3000";
const HEADED = process.argv.includes("--headed");
const SHOTS = join(dirname(fileURLToPath(import.meta.url)), "screenshots");
mkdirSync(SHOTS, { recursive: true });

// The API still throttles 10 requests/min per endpoint (roadmap 3.2), so a
// quick run would hit 429 and look like a real failure. Pace the writes.
const RATE_WAIT = 7000;
const pace = () => new Promise((r) => setTimeout(r, RATE_WAIT));

const stamp = Date.now();
const user = { name: "Flow Check", email: `flow${stamp}@example.com`, password: "flowpass1" };
const clientName = `Name Only ${stamp}`;
const projectTitle = `Flow Project ${stamp}`;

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

/**
 * Open a page, and if the list request came back 429 (roadmap 3.2: 10/min per
 * endpoint) wait for the window to roll over and try again, so the rate limit
 * doesn't look like a broken page.
 */
async function openPage(page, url, attempt = 0) {
  await page.goto(url, { waitUntil: "networkidle" });
  const toasts = page.locator('[role="status"]');
  if (await toasts.count()) {
    const text = await toasts.first().innerText();
    if (/failed to load/i.test(text) && attempt < 2) {
      console.log(`      (rate limited loading ${url} — waiting 61s)`);
      await dismissToasts(page);
      await new Promise((r) => setTimeout(r, 61000));
      return openPage(page, url, attempt + 1);
    }
  }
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

await step(page, "register a new account", async () => {
  await page.goto(`${WEB}/register`, { waitUntil: "networkidle" });
  await page.getByPlaceholder("John Doe").fill(user.name);
  await page.getByPlaceholder("you@example.com").fill(user.email);
  await page.getByPlaceholder("Min. 8 characters").fill(user.password);
  await page.getByRole("button", { name: /create account/i }).click();
  const msg = await toast(page);
  await page.waitForURL(/\/login/, { timeout: 15000 });
  return `toast: "${msg || "(none)"}"`;
});
await dismissToasts(page);
await pace();

await step(page, "sign in", async () => {
  await page.getByPlaceholder("you@example.com").fill(user.email);
  await page.locator('input[type="password"]').fill(user.password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 15000 });
  return "landed on /dashboard";
});
await dismissToasts(page);

await step(page, "add a client with only a name", async () => {
  await openPage(page, `${WEB}/clients`);
  await page.getByRole("button", { name: /^Add Client$/ }).click();
  await page.getByPlaceholder("John Doe").fill(clientName);
  await page.getByRole("button", { name: /^Add client$/ }).click();
  const msg = await toast(page);
  if (!/added/i.test(msg)) throw new Error(`unexpected toast: "${msg || "(none)"}"`);
  await page.waitForSelector(`text=${clientName}`, { timeout: 10000 });
  return `toast: "${msg}" — row visible, no email sent`;
});
await dismissToasts(page);
await pace();

await step(page, "create a project for that client", async () => {
  await openPage(page, `${WEB}/projects`);
  await page.getByRole("button", { name: /^New Project$/ }).click();
  await page.getByPlaceholder("Website redesign").fill(projectTitle);
  await page.locator("select").first().selectOption({ label: clientName });
  await page.getByRole("button", { name: /^Create project$/ }).click();
  const msg = await toast(page);
  if (!/created/i.test(msg)) throw new Error(`unexpected toast: "${msg || "(none)"}"`);
  return `toast: "${msg}" — no budget or dates sent`;
});
await dismissToasts(page);
await pace();

await step(page, "open the project page", async () => {
  await page.getByText(projectTitle).first().click();
  await page.waitForURL(/\/projects\/[0-9a-f-]{36}/, { timeout: 15000 });
  await page.waitForSelector("text=Tasks (", { timeout: 10000 });
  return `url: ${new URL(page.url()).pathname}`;
});
await dismissToasts(page);

await step(page, "add a task (no projectId in the body)", async () => {
  await page.getByRole("button", { name: /^Add Task$/ }).click();
  await page.getByPlaceholder("Task name").fill("Design the homepage");
  await page.getByRole("button", { name: /^Add task$/ }).click();
  const msg = await toast(page);
  if (!/added/i.test(msg)) throw new Error(`unexpected toast: "${msg || "(none)"}"`);
  await page.waitForSelector("text=Design the homepage", { timeout: 10000 });
  return `toast: "${msg}"`;
});
await dismissToasts(page);
await pace();

await step(page, "add an expense of 25.5 and check it reads $25.50", async () => {
  await page.getByRole("button", { name: /Expenses \(/ }).click();
  await page.getByRole("button", { name: /^Add Expense$/ }).click();
  await page.getByPlaceholder("Software license").fill("Hosting");
  await page.getByPlaceholder("0").fill("25.5");
  await page.locator('input[type="date"]').fill("2026-12-01");
  await page.getByRole("button", { name: /^Log expense$/ }).click();
  const msg = await toast(page);
  if (!/added/i.test(msg)) throw new Error(`unexpected toast: "${msg || "(none)"}"`);
  await dismissToasts(page);
  const shown = await page.locator("table").innerText();
  if (!shown.includes("$25.50")) throw new Error(`expected "$25.50" in the table, got: ${shown.replace(/\s+/g, " ").slice(0, 160)}`);
  return `toast: "${msg}" — displays $25.50`;
});
await dismissToasts(page);
await pace();

await step(page, "filter projects by a status tab", async () => {
  await openPage(page, `${WEB}/projects`);
  await page.getByRole("button", { name: /^Pending$/ }).click();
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
  await openPage(page, `${WEB}/invoices`);
  await page.getByRole("button", { name: /^New Invoice$/ }).click();
  const selects = page.locator("select");
  await selects.nth(0).selectOption({ label: clientName });
  await selects.nth(1).selectOption({ label: projectTitle });
  await page.locator('input[type="date"]').first().fill("2026-12-31");
  await page.getByPlaceholder("Service description").first().fill("Design work");
  const numbers = page.locator('input[type="number"]');
  await numbers.nth(0).fill("2");
  await numbers.nth(1).fill("25.5");
  await page.getByRole("button", { name: /^Create invoice$/ }).click();
  const msg = await toast(page);
  if (!/created/i.test(msg)) throw new Error(`unexpected toast: "${msg || "(none)"}"`);
  await dismissToasts(page);
  const body = await page.locator("body").innerText();
  if (!body.includes("$51.00")) throw new Error(`expected a total of $51.00, body had: ${body.replace(/\s+/g, " ").slice(0, 200)}`);
  return `toast: "${msg}" — total shows $51.00`;
});

// ---------------------------------------------------------------- 3.1
// Expired sign-in must not bounce between /login and /dashboard.

await step(page, "signed out: /dashboard asks for a sign-in, the landing page does not", async () => {
  // Start from a genuinely empty session, so this checks the middleware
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

await step(page, "wrong password shows an error without reloading", async () => {
  await page.goto(`${WEB}/login`, { waitUntil: "networkidle" });
  // If the page reloads, this marker disappears.
  await page.evaluate(() => { window.__noReload = true; });

  await page.getByPlaceholder("you@example.com").fill(user.email);
  await page.locator('input[type="password"]').fill("definitely-wrong");
  await page.getByRole("button", { name: /sign in/i }).click();

  const msg = await toast(page);
  if (!/invalid|password|too many/i.test(msg)) throw new Error(`unexpected toast: "${msg || "(none)"}"`);
  const survived = await page.evaluate(() => window.__noReload === true);
  if (!survived) throw new Error("the page reloaded instead of showing the error");
  if (new URL(page.url()).pathname !== "/login") throw new Error(`navigated to ${new URL(page.url()).pathname}`);
  return `toast: "${msg}" — still on /login, no reload`;
}, { expected: /Failed to load resource.*401/i });
await dismissToasts(page);
await pace();

await step(page, "sign in, then Sign out clears the cookie", async () => {
  await page.getByPlaceholder("you@example.com").fill(user.email);
  await page.locator('input[type="password"]').fill(user.password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 15000 });
  const signedIn = await tokenCookie(context);
  if (!signedIn?.value) throw new Error("no token cookie after signing in");

  await page.getByRole("button", { name: /^Sign out$/ }).click();
  await page.waitForURL(/\/login/, { timeout: 10000 });
  await page.waitForTimeout(1000); // a stale cookie would bounce us back here
  if (new URL(page.url()).pathname !== "/login") throw new Error(`bounced to ${new URL(page.url()).pathname}`);
  const after = await tokenCookie(context);
  if (after && after.value) throw new Error(`token cookie survived sign-out: "${after.value}"`);
  return "/dashboard -> Sign out -> /login, cookie gone, no bounce back";
});

await browser.close();

const failed = results.filter((r) => !r.pass);
console.log(`\n==== ${results.length - failed.length}/${results.length} steps passed ====`);
console.log(`screenshots: ${SHOTS}`);
const unexpected = consoleErrors.filter((e) => !/Failed to load resource.*401/i.test(e));
if (unexpected.length) {
  console.log(`\n${unexpected.length} unexpected console error(s):`);
  [...new Set(unexpected)].slice(0, 10).forEach((e) => console.log("  - " + e.slice(0, 200)));
}
if (failed.length || unexpected.length) process.exit(1);
