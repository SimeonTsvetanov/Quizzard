import { defineConfig } from "vitest/config";

export default defineConfig({
  // Tests import the workspace core from source (its package exports point to dist/, built later).
  resolve: {
    alias: [
      {
        find: "@simeonts/quizzard-core",
        replacement: new URL("./packages/core/src/index.ts", import.meta.url).pathname,
      },
      {
        find: "@simeonts/teamsync-random-team-generator-core",
        replacement: new URL("./miniapps/teams/packages/core/src/index.ts", import.meta.url)
          .pathname,
      },
      // The player's page exists only after `pnpm build`; no unit test reads it through this import (the export is handed its template).
      {
        find: /^@simeonts\/quizzard-quiz-player\/template\.html\?raw$/,
        replacement: new URL(
          "./miniapps/quiz/packages/miniapp/test/template-stub.ts",
          import.meta.url,
        ).pathname,
      },
    ],
  },
  test: {
    // Every test starts clean: spies/mocks, vi.stubGlobal and vi.stubEnv are undone after each test.
    restoreMocks: true,
    unstubGlobals: true,
    unstubEnvs: true,
    include: [
      "packages/*/test/**/*.test.ts",
      "miniapps/*/packages/*/test/**/*.test.ts",
      "app/src/**/*.test.ts",
      "app/build/**/*.test.ts",
      "scripts/**/*.test.ts",
    ],
    coverage: {
      provider: "v8",
      include: [
        "packages/core/src/**",
        "miniapps/quiz/packages/core/src/**",
        "miniapps/quiz/packages/online-core/src/**",
        "miniapps/quiz/packages/online/src/host/game/**",
        "miniapps/quiz/packages/agent-tools/src/**",
        "miniapps/quiz/packages/agent-link/src/**",
      ],
      // Overall, and each quiz package on its own (so the shell core's surplus cannot hide a gap there).
      thresholds: {
        lines: 90,
        "miniapps/quiz/packages/core/src/**": { lines: 90 },
        "miniapps/quiz/packages/online-core/src/**": { lines: 90 },
        "miniapps/quiz/packages/online/src/host/game/**": { lines: 90 },
        "miniapps/quiz/packages/agent-tools/src/**": { lines: 90 },
        "miniapps/quiz/packages/agent-link/src/**": { lines: 90 },
      },
    },
  },
});
