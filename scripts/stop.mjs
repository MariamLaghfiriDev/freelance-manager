/**
 * Stop the two dev servers, wherever they are running.
 *
 * `npm run dev` is usually in another terminal, so there is no child process
 * to signal here: find whatever is listening on 3000 and 3001 and ask it to
 * stop. Docker is stopped by the caller (`npm run stop`), not here.
 */
import { spawnSync } from "node:child_process";

const PORTS = [
  [3001, "api"],
  [3000, "web"],
];

for (const [port, name] of PORTS) {
  const lsof = spawnSync("lsof", ["-ti", `tcp:${port}`, "-sTCP:LISTEN"], {
    encoding: "utf8",
  });
  const pids = (lsof.stdout ?? "").split("\n").filter(Boolean);
  if (pids.length === 0) {
    console.log(`${name}: nothing listening on ${port}`);
    continue;
  }
  for (const pid of pids) {
    // SIGTERM, the same as Ctrl+C would amount to: let it close its handles.
    try {
      process.kill(Number(pid), "SIGTERM");
      console.log(`${name}: stopped ${pid} (port ${port})`);
    } catch (err) {
      console.log(`${name}: could not stop ${pid} — ${err.message}`);
    }
  }
}
