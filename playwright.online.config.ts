import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { app } from "./app.config.ts";
import base from "./playwright.config.ts";
import { previewServer, workerServer } from "./scripts/e2e-servers.ts";

// Only for `pnpm e2e:online` (docs/online/PLAN.md ON-05a; .github/workflows/online-e2e.yml), not part of `pnpm e2e`: "Play
// online" against a real room server on this machine. Two servers: the e2e build (QUIZZARD_E2E=1 — its room server is
// http://localhost:8787, app/test/vite.e2e.config.ts) on its own port, so a running `pnpm e2e` preview is not reused, and
// the room server in wrangler's local workerd (`pnpm rooms:dev`'s command), which lets that page in through ORIGINS and
// keeps its rooms in a folder of its own, emptied at the start of each run. Chromium only. `E2E_ROOMS_PORT=<port>` moves
// the room server, for a machine where 8787 serves another checkout's — build with the same variable, the page's address
// of it is built in (a build for another port stops the run at once). `E2E_APP_PORT=<port>` moves the page's preview, for a
// machine where 4273 already serves another checkout's build (it would be reused, outside CI).
const APP_PORT = Number(process.env["E2E_APP_PORT"] ?? "4273");
const ROOMS_PORT = Number(process.env["E2E_ROOMS_PORT"] ?? "8787");
// One folder per port: another checkout running its own room server on another port never empties this one.
const ROOMS_STATE = join(tmpdir(), `quizmage-rooms-e2e-${String(ROOMS_PORT)}`);
/** The e2e build's page: its CSP names the room server the build was made for. */
const E2E_PAGE = join(import.meta.dirname, "app/test/dist/index.html");

/**
 * Stops at once, with what to do, when the e2e build is missing or talks to a room server on another port: every
 * request of the page would be refused by its own CSP, and the specs would only time out.
 */
function checkBuiltRoomsPort(): void {
  if (!existsSync(E2E_PAGE)) throw new Error(`pnpm e2e:online: no e2e build (${E2E_PAGE}); run \`pnpm build\` first`);
  // Every local server the page may talk to: the room server's, and since AG-07 the assistants' relay's too (app/build/e2e-agents.ts).
  const connect = /connect-src[^;"]*/.exec(readFileSync(E2E_PAGE, "utf8"))?.[0] ?? "";
  const built = [...connect.matchAll(/\bhttp:\/\/localhost:(\d+)/g)].map((match) => match[1] ?? "");
  if (!built.includes(String(ROOMS_PORT))) {
    throw new Error(`pnpm e2e:online: the e2e build talks to local servers on port ${built.join(", ") || "none"}, this run starts the room server on ${String(ROOMS_PORT)}; build again with E2E_ROOMS_PORT=${String(ROOMS_PORT)}`);
  }
}
checkBuiltRoomsPort();

/** The room server's committed config; deploys (rooms.yml) and the workerd tests read only this one. */
const ROOMS_CONFIG = join(import.meta.dirname, "services/rooms/wrangler.jsonc");
/** A git-ignored copy for this run, beside it so its paths (`main`, `$schema`) resolve the same. */
const E2E_ROOMS_CONFIG = join(import.meta.dirname, "services/rooms/wrangler.e2e.jsonc");
/** Rooms and sockets a minute the local server allows one address in the e2e run: the whole suite comes from localhost. */
const E2E_RATE_LIMIT = 1_000;

/**
 * Writes the e2e copy of the room server's config: the committed file with only the two `ratelimits` numbers raised
 * (CREATE 5 and JOIN 60 a minute per address would refuse a suite that opens a room per spec file and many phone
 * sockets, all from one address) and without its `routes` line. Nothing else changes, and no deployed Worker can be switched to these numbers: they
 * live only in this file, which `wrangler dev -c` reads here; the limit itself is tested in workerd
 * (services/rooms/test) against the committed numbers.
 */
function writeE2eRoomsConfig(): void {
  const committed = readFileSync(ROOMS_CONFIG, "utf8");
  let raised = 0;
  const copy = committed.replace(/("simple"\s*:\s*\{\s*"limit"\s*:\s*)\d+/g, (_whole, head: string) => {
    raised += 1;
    return `${head}${String(E2E_RATE_LIMIT)}`;
  });
  if (raised !== 2) throw new Error(`pnpm e2e:online: expected the 2 rate limits of ${ROOMS_CONFIG}, found ${String(raised)}`);
  // The local server has no domain: the one `routes` line (the custom domain rooms.quizmage.com) is left out of the copy.
  const lines = copy.split("\n");
  const local = lines.filter((line) => !/^\s*"routes"\s*:/.test(line));
  if (lines.length - local.length !== 1) throw new Error(`pnpm e2e:online: expected the one "routes" line of ${ROOMS_CONFIG}, found ${String(lines.length - local.length)}`);
  writeFileSync(E2E_ROOMS_CONFIG, `// Written by playwright.online.config.ts for the local e2e run only (git-ignored); never deployed.\n${local.join("\n")}`);
}

// Every run starts with an empty room server: the day's cap is kept in that folder too, so back-to-back runs would be
// refused rooms. Only the runner clears it and writes the e2e config, before it starts the server: the test workers read
// this file as well (they have TEST_WORKER_INDEX).
if (process.env["TEST_WORKER_INDEX"] === undefined) {
  rmSync(ROOMS_STATE, { recursive: true, force: true });
  writeE2eRoomsConfig();
}

export default defineConfig({
  ...base,
  testDir: "tests/online",
  use: { ...base.use, baseURL: `http://localhost:${String(APP_PORT)}${app.basePath}` },
  webServer: [
    { ...previewServer(APP_PORT), port: APP_PORT, reuseExistingServer: !process.env["CI"], env: { QUIZZARD_E2E: "1" } },
    {
      ...workerServer("rooms", `-c wrangler.e2e.jsonc --port ${String(ROOMS_PORT)} --persist-to "${ROOMS_STATE}" --var ORIGINS:http://localhost:${String(APP_PORT)} ROOMS_PER_ADDRESS:${String(E2E_RATE_LIMIT)}`),
      port: ROOMS_PORT,
      // Never another server on that port: it would not let this page in (ORIGINS) or would run other code.
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
