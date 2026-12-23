import { defineConfig } from "vitest/config";

export default defineConfig({
  // Tests import the workspace core from source (its package exports point to dist/, built later).
  resolve: {
    alias: {
      "@simeonts/quizzard-core": new URL("./packages/core/src/index.ts", import.meta.url).pathname,
      "@simeonts/teamsync-random-team-generator-core": new URL("./miniapps/teams/packages/core/src/index.ts", import.meta.url).pathname,
    },
  },
  test: {
    // Every test starts clean: spies/mocks, vi.stubGlobal and vi.stubEnv are undone after each test.
    restoreMocks: true,
    unstubGlobals: true,
    unstubEnvs: true,
    include: ["packages/*/test/**/*.test.ts", "miniapps/*/packages/*/test/**/*.test.ts", "app/src/**/*.test.ts", "app/build/**/*.test.ts", "scripts/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["packages/core/src/**", "miniapps/quiz/packages/core/src/**", "miniapps/quiz/packages/online-core/src/**", "miniapps/quiz/packages/online/src/host/game/**", "miniapps/quiz/packages/agent-tools/src/**", "miniapps/quiz/packages/agent-link/src/**"],
      // Overall, and each quiz package on its own (so the shell core's surplus cannot hide a gap there).
      thresholds: { lines: 90, "miniapps/quiz/packages/core/src/**": { lines: 90 }, "miniapps/quiz/packages/online-core/src/**": { lines: 90 }, "miniapps/quiz/packages/online/src/host/game/**": { lines: 90 }, "miniapps/quiz/packages/agent-tools/src/**": { lines: 90 }, "miniapps/quiz/packages/agent-link/src/**": { lines: 90 } },
    },
  },
});
