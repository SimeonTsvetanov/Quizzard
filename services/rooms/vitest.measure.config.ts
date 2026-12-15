// The measuring game (scripts/play-game.ts) in workerd: the room server's test setup, with only that file and time for
// three whole games. `pnpm rooms:measure`; never part of `pnpm rooms:test` or `pnpm verify`.
import { defineConfig } from "vitest/config";
import rooms from "./vitest.config.ts";

export default defineConfig({
  ...rooms,
  // `silent: false`: Vitest 5 prints a passing test's console lines only when told to, and the lines are the report.
  test: { ...rooms.test, include: ["scripts/play-game.ts"], testTimeout: 300_000, silent: false },
});
