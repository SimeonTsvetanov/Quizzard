// `pnpm agents:measure`, and the second project of `pnpm agents:test`: whole sessions in workerd with EVERY cap "off",
// counting what one costs — requests to the Worker, to the Durable Objects, and SQLite rows as the desk counts them
// (docs/agents/PLAN.md §3) — and proving that "off" removes the limits.
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      remoteBindings: false,
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: { PUBLIC_URL: "https://agents.test", ROWS_PER_DAY: "off", LINKS_PER_DAY: "off", CALLS_PER_DAY: "off", CALLS_PER_LINK: "off", CODE_TRIES: "off", LINKS_PER_ADDRESS: "off", LINKS_PER_DEVICE: "off", WAIT_SECONDS_PER_DAY: "off", REGISTRATIONS_PER_DAY: "off", WRONG_CODES_PER_DAY: "off", INBOX_PER_DAY: "off", INBOX_PER_DEVICE: "off", RATE_LIMITS: "off" },
      },
    }),
  ],
  test: {
    include: ["test/measure.test.ts"],
    restoreMocks: true,
    // `silent: false`: Vitest 5 prints a passing test's console lines only when told to, and the lines are the report.
    silent: false,
  },
});
