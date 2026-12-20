/**
 * Wait until Postgres is actually accepting connections.
 *
 * `docker compose up -d` returns as soon as the container is created, which
 * is well before the database is listening — the API would start, fail its
 * first connection and exit. pg_isready inside the container is the same
 * check the compose healthcheck uses.
 */
import { spawnSync } from "node:child_process";

/** `container_name` in docker-compose.yml. */
const CONTAINER = "freelance-manager-db";
const TIMEOUT_MS = 60_000;
const EVERY_MS = 1000;

const ready = () =>
  spawnSync(
    "docker",
    ["exec", CONTAINER, "pg_isready", "-U", "postgres", "-d", "freelance-manager"],
    { stdio: "ignore" },
  ).status === 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const startedAt = Date.now();

process.stdout.write("Waiting for Postgres");
while (Date.now() - startedAt < TIMEOUT_MS) {
  if (ready()) {
    console.log(` — ready in ${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
    process.exit(0);
  }
  process.stdout.write(".");
  await sleep(EVERY_MS);
}

console.error(
  `\n\nPostgres did not answer within ${TIMEOUT_MS / 1000}s.` +
    `\nCheck the container with: docker compose logs postgres\n`,
);
process.exit(1);
