import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { app } from "./app.config.ts";
import base from "./playwright.config.ts";

// Only for `pnpm e2e:online` (docs/online/PLAN.md ON-05a; .github/workflows/online-e2e.yml), not part of `pnpm e2e`: "Play
// online" against a real room server on this machine. Two servers: the e2e build (QUIZZARD_E2E=1 — its room server is
// http://localhost:8787, app/test/vite.e2e.config.ts) on its own port, so a running `pnpm e2e` preview is not reused, and
// the room server in wrangler's local workerd (`pnpm rooms:dev`'s command), which lets that page in through ORIGINS and
// keeps its rooms in a folder of its own. Chromium only. `E2E_ROOMS_PORT=<port>` moves the room server, for a machine where
// 8787 serves another checkout's — build with the same variable, the page's address of it is built in.
const APP_PORT = 4273;
const ROOMS_PORT = Number(process.env["E2E_ROOMS_PORT"] ?? "8787");
const ROOMS_STATE = join(tmpdir(), "quizmage-rooms-e2e");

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
