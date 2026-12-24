import { existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { app } from "./app.config.ts";
import base from "./playwright.config.ts";
import { previewServer, workerServer } from "./scripts/e2e-servers.ts";

// Only for `pnpm e2e:agents` (docs/agents/PLAN.md AG-07; .github/workflows/agents-e2e.yml), not part of `pnpm e2e`:
// "Connect an assistant" through door B against a real relay on this machine, modelled on playwright.online.config.ts.
// Two servers: the e2e build (QUIZZARD_E2E=1 — its relay is http://localhost:8789, app/build/e2e-agents.ts) on its own
// port, so a running `pnpm e2e` or `pnpm e2e:online` preview is not reused, and the relay in wrangler's local workerd,
// which lets that page in through ORIGINS and keeps its devices and sign-ins in a folder of its own, emptied at the start
// of each run. Chromium only. `E2E_AGENTS_PORT=<port>` moves the relay — build with the same variable, the page's
// address of it is built in (a build for another port stops the run at once); 8788 is left to `pnpm agents:dev`.
// `E2E_APP_PORT=<port>` moves the page's preview.
const APP_PORT = Number(process.env["E2E_APP_PORT"] ?? "4274");
const AGENTS_PORT = Number(process.env["E2E_AGENTS_PORT"] ?? "8789");
/** The local relay's origin, as the page and the test assistant reach it. */
const RELAY = `http://localhost:${String(AGENTS_PORT)}`;
// One folder per port: another checkout running its own relay on another port never empties this one.
const AGENTS_STATE = join(tmpdir(), `quizmage-agents-e2e-${String(AGENTS_PORT)}`);
/** The e2e build's page: its CSP names the relay the build was made for. */
const E2E_PAGE = join(import.meta.dirname, "app/test/dist/index.html");

/**
 * Stops at once, with what to do, when the e2e build is missing or talks to a relay on another port: the page's socket
 * and requests would be refused by its own CSP, and the specs would only time out.
 */
function checkBuiltAgentsPort(): void {
  if (!existsSync(E2E_PAGE)) throw new Error(`pnpm e2e:agents: no e2e build (${E2E_PAGE}); run \`pnpm build\` first`);
  const connect = /connect-src[^;"]*/.exec(readFileSync(E2E_PAGE, "utf8"))?.[0] ?? "";
  if (!connect.split(" ").includes(RELAY)) {
    throw new Error(`pnpm e2e:agents: the e2e build does not talk to the relay on port ${String(AGENTS_PORT)} (its connect-src: ${connect}); build again with E2E_AGENTS_PORT=${String(AGENTS_PORT)}`);
  }
}
checkBuiltAgentsPort();

// Every run starts with an empty relay: the day's caps are kept in that folder too. Only the runner clears it, before it
// starts the server: the test workers read this file as well (they have TEST_WORKER_INDEX).
if (process.env["TEST_WORKER_INDEX"] === undefined) rmSync(AGENTS_STATE, { recursive: true, force: true });

// The specs' test assistant reaches the relay at this address (tests/agents/support/assistant.ts).
process.env["E2E_AGENTS_URL"] = RELAY;

/**
 * What the relay's own `dev` command (services/agents/package.json) hands to `wrangler dev`, on this run's port: the
 * committed config and three values of this run only, none of which a deployed Worker can be switched to from here:
 * the address it is reached at (wrangler would otherwise hand it requests for the custom domain), the one page it lets
 * in, and its per-minute rate limits off — the whole suite comes from localhost; the limits themselves are tested in
 * workerd (services/agents/test). Started as wrangler itself, so that the run's end stops workerd too
 * (scripts/e2e-servers.ts).
 */
const RELAY_ARGS = [
  `--port ${String(AGENTS_PORT)}`,
  `--local-upstream localhost:${String(AGENTS_PORT)} --upstream-protocol http`,
  `--persist-to "${AGENTS_STATE}"`,
  `--var PUBLIC_URL:${RELAY} ORIGINS:http://localhost:${String(APP_PORT)} RATE_LIMITS:off`,
].join(" ");

export default defineConfig({
  ...base,
  testDir: "tests/agents",
  use: { ...base.use, baseURL: `http://localhost:${String(APP_PORT)}${app.basePath}` },
  webServer: [
    { ...previewServer(APP_PORT), port: APP_PORT, reuseExistingServer: !process.env["CI"], env: { QUIZZARD_E2E: "1" } },
    {
      ...workerServer("agents", RELAY_ARGS),
      port: AGENTS_PORT,
      // Never another server on that port: it would not let this page in (ORIGINS) or would run other code.
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
