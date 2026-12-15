import { existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { app } from "./app.config.ts";
import base from "./playwright.config.ts";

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
const ROOMS_STATE = join(tmpdir(), "quizmage-rooms-e2e");
/** The e2e build's page: its CSP names the room server the build was made for. */
const E2E_PAGE = join(import.meta.dirname, "app/test/dist/index.html");

/**
 * Stops at once, with what to do, when the e2e build is missing or talks to a room server on another port: every
 * request of the page would be refused by its own CSP, and the specs would only time out.
 */
function checkBuiltRoomsPort(): void {
  if (!existsSync(E2E_PAGE)) throw new Error(`pnpm e2e:online: no e2e build (${E2E_PAGE}); run \`pnpm build\` first`);
  const built = /connect-src[^;"]*\bhttp:\/\/localhost:(\d+)/.exec(readFileSync(E2E_PAGE, "utf8"))?.[1] ?? "none";
  if (built !== String(ROOMS_PORT)) {
    throw new Error(`pnpm e2e:online: the e2e build talks to the room server on port ${built}, this run starts it on ${String(ROOMS_PORT)}; build again with E2E_ROOMS_PORT=${String(ROOMS_PORT)} (or run with E2E_ROOMS_PORT=${built})`);
  }
}
checkBuiltRoomsPort();
// Every run starts with an empty room server: the local rate limits (CREATE: 5 rooms a minute, wrangler.jsonc) and the
// day's cap are kept in that folder too, so back-to-back runs would be refused rooms. Only the runner clears it, before
// it starts the server: the test workers read this file as well (they have TEST_WORKER_INDEX).
if (process.env["TEST_WORKER_INDEX"] === undefined) rmSync(ROOMS_STATE, { recursive: true, force: true });

export default defineConfig({
  ...base,
  testDir: "tests/online",
  use: { ...base.use, baseURL: `http://localhost:${String(APP_PORT)}${app.basePath}` },
  webServer: [
    { command: `pnpm -F app preview --port ${String(APP_PORT)} --strictPort`, port: APP_PORT, reuseExistingServer: !process.env["CI"], env: { QUIZZARD_E2E: "1" } },
    {
      command: `pnpm -F quizmage-rooms dev --port ${String(ROOMS_PORT)} --persist-to "${ROOMS_STATE}" --var ORIGINS:http://localhost:${String(APP_PORT)}`,
      port: ROOMS_PORT,
      // Never another server on that port: it would not let this page in (ORIGINS) or would run other code.
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
