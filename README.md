# Freelance Manager

Manage clients, projects, tasks, expenses and invoices — and see what you've earned and what you're still owed.

- `backend/` — NestJS 11 API (PostgreSQL, TypeORM, JWT auth) on port 3001
- `frontend/` — Next.js 16 app (landing page, sign in, dashboard) on port 3000
- `qa/` — API smoke test and Playwright browser test

## Run locally

You need Docker Desktop running, and Node 20 or newer.

```bash
npm install          # once, at the root
npm run dev
```

That brings up Postgres, waits for it to accept connections, then starts the
API and the web app together — `api` and `web` in the output. Open
<http://localhost:3000>. Ctrl+C stops both.

Dependencies for the two apps are installed on first run; if you have never
built them, run `npm install` in `backend/` and `frontend/` as well.

| Command | What it does |
|---|---|
| `npm run dev` | database, API and web app, all at once |
| `npm run db` | just the database |
| `npm run stop` | stops the API, the web app and the database |
| `npm test` | the API smoke test and the browser flow check, against the running servers |

If Docker isn't running, `npm run dev` says so and stops.

See **[AUDIT.md](AUDIT.md)** for setup steps, the latest audit, known issues and recommendations.
