import { defineConfig } from "@playwright/test";
import online from "../../../playwright.online.config.ts";

// The host's screens of "Play online" as pictures, for comparing with the screens on paper (docs/online/screens; PLAN
// ON-05b): `playwright test -c tests/online/pictures/playwright.config.ts` after `pnpm build`, with the same two servers
// as `pnpm e2e:online`. Not part of `pnpm verify` or `pnpm e2e:online` (its files are not specs). The pictures go to
// ONLINE_PICTURES_DIR (default test-results/online-pictures), named as the screens on paper: `<id>-<device>-<theme>.png`.
export default defineConfig({
  ...online,
  testDir: ".",
  testMatch: "*.pictures.ts",
  // One room server for every picture: its rate limit allows five new rooms a minute.
  workers: 1,
  fullyParallel: false,
  retries: 0,
});
