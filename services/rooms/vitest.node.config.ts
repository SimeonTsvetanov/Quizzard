// The room server's Node-side scripts (the deploy guard scripts/check-config.ts) tested in Node, not workerd: they read
// files and use wrangler's own config reader. Run by `pnpm rooms:test` after the workerd project.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["scripts/**/*.test.ts"],
    restoreMocks: true,
  },
});
