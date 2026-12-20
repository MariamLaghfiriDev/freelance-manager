/**
 * Refuse to go further when the Docker daemon isn't up.
 *
 * `docker compose up` on a stopped Docker Desktop prints a connection error
 * about a socket, which says nothing about what to do. This says it.
 */
import { spawnSync } from "node:child_process";

const probe = spawnSync("docker", ["info"], { stdio: "ignore" });

if (probe.error?.code === "ENOENT") {
  console.error("\nDocker isn't installed, or isn't on your PATH.\n");
  process.exit(1);
}
if (probe.status !== 0) {
  console.error("\nStart Docker Desktop first.\n");
  process.exit(1);
}
