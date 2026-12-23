// The relay's tests run inside workerd (as the room server's: docs/online/ARCHITECTURE.md §8), a Vitest project of their
// own: the root config never includes services/agents/test. `pnpm agents:test`; not part of `pnpm verify`.
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      // Never a remote proxy session: the tests talk to no Cloudflare account.
      remoteBindings: false,
      wrangler: { configPath: "./wrangler.jsonc" },
      // Caps small enough to reach in a test file, a second page to read a list of origins, a browser page allowed at
      // /mcp, and a call that gives up after a third of a second.
      miniflare: {
        bindings: {
          PUBLIC_URL: "https://agents.test",
          ORIGINS: "https://quizmage.com, http://localhost:4273",
          MCP_ORIGINS: "https://inspector.test",
          CALL_TIMEOUT_MS: "300",
          LINKS_PER_DAY: "6",
          CALLS_PER_DAY: "100",
          CALLS_PER_LINK: "60",
          ROWS_PER_DAY: "400",
          WAIT_SECONDS_PER_DAY: "30",
          REGISTRATIONS_PER_DAY: "12",
          LINKS_PER_ADDRESS: "4",
          LINKS_PER_DEVICE: "4",
          WRONG_CODES_PER_DAY: "12",
          INBOX_PER_DAY: "7",
          INBOX_PER_DEVICE: "6",
        },
      },
    }),
  ],
  test: {
    include: ["test/**/*.test.ts"],
    exclude: ["test/measure.test.ts"],
    restoreMocks: true,
  },
});
