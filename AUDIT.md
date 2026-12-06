# Freelance Manager — Code Audit, Fixes & Browser Test

**Date:** 3 December 2026 · **Branch:** `fix/audit-and-landing` · **Scope:** `backend/` (NestJS 11 + TypeORM + Postgres) and `frontend/` (Next.js 16)

## Summary

| | Before | After |
|---|---|---|
| Fresh `npm ci` (backend) | ❌ fails (peer-dependency conflict) | ✅ |
| Unit tests | 1 / 4 passing | 8 / 8 passing |
| E2E test | ❌ fails | ✅ |
| ESLint | 2 errors, 1 warning | ✅ clean (backend + frontend) |
| Live API smoke test (39 checks) | 14 failures, then crashed before finishing | **39 / 39** |
| Browser test (23 checks) | n/a — frontend was the Next.js starter page | **23 / 23** |

The most serious problems were:

1. **Invoices didn't work at all.** Every create, list or read returned HTTP 500.
2. **Users could reach other users' data.** A user could attach another user's client to their own project or invoice, and move their tasks or expenses into someone else's project.
3. **Invoice numbers clashed between users.** The second user to create an invoice got a 500.

All issues below marked ✅ are fixed on this branch.

---

## How it was tested

- **Static checks:** `tsc`, ESLint and Jest on both apps.
- **Live API:** the backend ran against a real PostgreSQL 16 database. [`qa/smoke.mjs`](qa/smoke.mjs) calls every endpoint as two separate users and tries the risky cases: cross-user access, malformed IDs, bad filters and invoice numbering.
- **Browser:** [`qa/browser.py`](qa/browser.py) (Playwright/Chromium) checks the following:
  - the landing page on desktop (1440px) and mobile (390px), plus reduced motion, keyboard focus, horizontal overflow and that every internal link resolves;
  - register → dashboard → sign out → wrong password → sign in;
  - the route guard and the 404 page;
  - the message shown when the API is down;
  - JavaScript console errors.

Run them yourself:

```bash
node qa/smoke.mjs http://localhost:3001      # API must be running
python3 qa/browser.py                        # API + frontend must be running (pip install playwright)
```

---

## Findings

Severity: 🔴 Critical — broken feature or data exposure · 🟠 High · 🟡 Medium · ⚪ Low

| # | Sev | Area | Issue | Status |
|---|---|---|---|---|
| 1 | 🔴 | Invoices | `Invoice` entity had no `items` relation, but every query loaded `relations: ['items']`, so all invoice endpoints and invoice creation crashed with 500 | ✅ |
| 2 | 🔴 | Security | Project and invoice creation never checked that `clientId`/`projectId` belonged to the user, so you could attach another user's client. The dashboard then showed that client's details | ✅ |
| 3 | 🔴 | Security | `PATCH` on a task or expense accepted `projectId`, so a user could move their task or expense into **another user's project** (confirmed live: the task disappeared from the owner's list) | ✅ |
| 4 | 🔴 | Invoices | `invoiceNumber` was globally unique but generated per user (`INV-2026-001` for everyone), so the second user's first invoice crashed | ✅ |
| 5 | 🟠 | Invoices | Numbers came from `COUNT(*) + 1`, so deleting an invoice made the next number collide with an existing one | ✅ |
| 6 | 🟠 | Tasks/Expenses | Create required `projectId` in the body even though it is already in the URL (`/projects/:projectId/tasks`), so the natural request failed with 400 | ✅ |
| 7 | 🟠 | Tasks/Expenses | `GET/PATCH/DELETE /projects/:A/tasks/:id` ignored `:A`, so a task could be reached through any project URL | ✅ |
| 8 | 🟠 | API | A malformed ID (`/clients/abc`) or a bad status filter (`?status=bogus`) caused a Postgres error, returned as 500 instead of 400 | ✅ |
| 9 | 🟠 | Setup | `npm ci` failed on a fresh clone: `class-validator@0.15` conflicts with `@nestjs/mapped-types@2.1.0` | ✅ bumped to 2.1.1 |
| 10 | 🟠 | Invoices | Invoice and its line items were saved in separate statements, so a failure left an invoice with no items and the wrong total | ✅ transaction |
| 11 | 🟡 | Data | Postgres `decimal` columns came back as strings (`"1500.50"`), so frontend maths like `a + b` would concatenate them | ✅ number transformer |
| 12 | 🟡 | Invoices | Floating-point totals (`3 × 0.10 = 0.30000000000000004`) | ✅ rounded to cents |
| 13 | 🟡 | Invoices | An invoice with zero items was accepted (total 0) | ✅ `@ArrayMinSize(1)` |
| 14 | 🟡 | Invoices | The `overdue` status existed but nothing ever set it | ✅ sent invoices past their due date are flagged on list and dashboard |
| 15 | 🟡 | Auth | `Alice@x.com` and `alice@x.com` could register as two accounts, and login was case-sensitive | ✅ normalized + case-insensitive lookup |
| 16 | 🟡 | Auth | Password hash was loaded on every authenticated request (`req.user`), so one careless `return user` would leak it | ✅ `select: false` |
| 17 | 🟡 | Auth | A deleted user's still-valid token wasn't explicitly rejected | ✅ |
| 18 | 🟡 | Config | Missing `JWT_SECRET` gave a cryptic Passport error; there was no `.env.example` | ✅ clear startup error + `.env.example` in both apps |
| 19 | 🟡 | Config | `synchronize: true` was hard-coded and would alter or drop production tables on deploy | ✅ only when `DB_SYNC=true` and not production |
| 20 | 🟡 | Security | CORS allowed every origin | ✅ `CORS_ORIGIN` allow-list |
| 21 | 🟡 | Validation | Project `endDate` could be before `startDate`; empty names and titles were accepted | ✅ |
| 22 | ⚪ | Routing | `AppController` was never registered, so `GET /` returned 404 and the e2e test failed | ✅ now a public health check |
| 23 | ⚪ | Tests | The 3 generated spec files couldn't resolve dependencies; the e2e test had a broken `supertest` import and never closed the app | ✅ real tests with mocks |
| 24 | ⚪ | Lint | 2 Prettier errors; unhandled `bootstrap()` promise | ✅ |
| 25 | ⚪ | Frontend | The frontend was still the create-next-app starter: no pages, no API connection | ✅ landing, sign-in, register, dashboard |

### Details for the critical issues

**#1: Invoices crash.**
*Reproduce:* `POST /invoices` with valid data. The response is 500, and the log shows `EntityPropertyNotFoundError: Property "items" was not found in "Invoice"`.
*Fix:* added `@OneToMany(() => InvoiceItem, item => item.invoice) items` and the inverse side on `InvoiceItem`.

**#2 and #3: Cross-user access.**
*Reproduce:*
- As Alice: `POST /projects { clientId: <Bob's client> }` returns 201.
- As Alice: `PATCH /projects/<A>/tasks/<t> { projectId: <Bob's project> }` returns 200. Alice can no longer see the task, and it now sits in Bob's project.

*Fix:*
- Services now verify ownership through `ClientsService.findOne(userId, …)` and `ProjectsService.findOne(userId, …)`.
- Invoices also check that the project belongs to the selected client.
- `projectId` was removed from the task and expense DTOs, so it can only come from the URL. Sending it in the body is now rejected with 400.

**#4 and #5: Invoice numbering.**
*Fix:* uniqueness is now per user (`@Index(['userId','invoiceNumber'], { unique: true })`). The next number is `MAX(existing) + 1` for the current year, so deletions no longer cause reuse.

> ⚠️ **Database note:** because #4 changes a unique constraint, an existing dev database may need the old `invoices.invoiceNumber` unique constraint dropped. The simplest option in development is to recreate the database with `DB_SYNC=true`.

---

## Not fixed: recommendations

These need a product decision or are larger than a bug fix:

1. **Use migrations instead of `synchronize`.** Generate TypeORM migrations before the first real deployment.
2. **Fractional quantities.** `InvoiceItem.quantity` is an integer, but freelancers often bill 1.5 hours. Consider `decimal(10,2)`.
3. **Currency.** Amounts have no currency field. Add one per user or per invoice (MAD, EUR, USD…).
4. **Rate-limit `/auth/login`** with `@nestjs/throttler` to slow down password guessing.
5. **Token storage.** The frontend keeps the JWT in `localStorage`, which is simple but readable by any injected script. A move to an httpOnly cookie is worth it before launch.
6. **Invoice number race.** Two invoices created at the same moment by the same user can still compute the same number. The unique index makes the second one fail rather than duplicate, but a retry or a Postgres sequence per user would make it seamless.
7. **Pagination.** `GET /clients`, `/projects` and `/invoices` return everything.
8. **Remaining frontend screens.** Clients, projects, tasks, expenses and invoice pages still need building. The API is ready for them.
9. **Redundant guards.** `@UseGuards(JwtAuthGuard)` on each controller duplicates the global guard. It's harmless and can be removed.
10. **`npm audit`** reports advisories in dev dependencies. Review them with `npm audit` in each app.

---

## Design: landing page and app shell

The starter page was replaced with a branded landing page plus working **sign in**, **create account** and **dashboard** pages wired to the API.

- **Concept:** the hero is an invoice that builds itself. Tracked tasks appear as line items, the total is highlighted, and a "Paid" stamp lands. It's the product's whole story in one moment. The animation is pure CSS and is skipped when the user has reduced motion turned on.
- **Palette (ledger):** ink `#1B2550`, paper `#FBFCFE`, ledger `#E9EDF4`, rule `#C9D3E6`, paid `#137A55`, overdue `#B4541A`, highlighter `#F3DC6B`. The same status colours are used in the landing page and the dashboard.
- **Type:** Bricolage Grotesque for display text and Instrument Sans for body text, both self-hosted via `@fontsource` so the build doesn't depend on Google Fonts. Money uses tabular figures.
- **Features section** is a ledger list, with each row showing a real UI fragment (status pills, amounts), instead of a grid of identical cards.
- **Accessibility:** visible keyboard focus, semantic headings and lists, form labels, `role="alert"` error messages, no horizontal scroll at 390px.
- **Error copy** says what happened and what to do, for example: "Can't reach the server at … Check that the API is running."

Screenshots from the browser test are in [`qa/screenshots/`](qa/screenshots).

---

## Running locally

```bash
# Database
createdb freelance

# API (http://localhost:3001)
cd backend
cp .env.example .env          # set JWT_SECRET
npm ci
npm run start:dev

# Web (http://localhost:3000)
cd ../frontend
cp .env.example .env.local
npm ci
npm run dev
```
