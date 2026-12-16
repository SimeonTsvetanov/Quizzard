// The room server's tests run inside workerd (docs/online/ARCHITECTURE.md §8), a Vitest project of their own: the root
// config never includes services/rooms/test. `pnpm rooms:test`; not part of `pnpm verify` (D6).
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      // Never a remote proxy session: the tests talk to no Cloudflare account.
      remoteBindings: false,
      wrangler: { configPath: "./wrangler.jsonc" },
      // A cap small enough to reach in a test file, and a second page to read a list of origins.
      miniflare: { bindings: { ROOMS_PER_DAY: "3", ROOMS_PER_ADDRESS: "2", ROOMS_ALERT_AT: "2", ORIGINS: "https://quizmage.com, http://localhost:4273" } },
    }),
  ],
  test: {
    include: ["test/**/*.test.ts"],
    restoreMocks: true,
  },
});
