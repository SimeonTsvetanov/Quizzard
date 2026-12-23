import { defineConfig } from "@playwright/test";
import agents from "../../../playwright.agents.config.ts";

// The pictures of docs/how-to/connect-an-assistant.md (`pnpm docs:images:agents`, after `pnpm build`), with the same
// two servers as `pnpm e2e:agents`: the e2e build's preview and the relay in wrangler's local workerd. Not part of
// `pnpm verify`, `pnpm docs:images` (that run has no relay) or `pnpm e2e:agents` (its files are not specs). Built as
// the pictures of "Play online" are (tests/online/pictures).
export default defineConfig({
  ...agents,
  testDir: ".",
  testMatch: "*.pictures.ts",
  // One relay for every picture, one theme after the other: each run draws its own code and signs in once.
  workers: 1,
  fullyParallel: false,
  retries: 0,
});
