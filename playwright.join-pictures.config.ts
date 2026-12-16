import { defineConfig } from "@playwright/test";
import online from "./playwright.online.config.ts";

// Only by hand, never in `pnpm verify` or `pnpm e2e:online` (online PLAN ON-06a): the real phone page /join photographed
// as the approved mock-ups are (docs/online/screens: P1 at 360 and 320 px, P1b, P2, P3, P7, P8a, P8b; the answer screens
// P4a–P4f, P4c and P4f also at 320, P4c-kb, P4f-kb, P5, P5b, P6a–P6c; light and dark; in Bulgarian), with the same file
// names, to put them side by side — and three of ON-06c without a mock-up of their own: P4a-several, P5-pyramid,
// P6-pyramid. The same two servers as `pnpm e2e:online`.
//   JOIN_PICTURES=<folder> pnpm exec playwright test -c playwright.join-pictures.config.ts
// (with E2E_ROOMS_PORT / E2E_APP_PORT as for e2e:online). Without JOIN_PICTURES they go to test-results/join-pictures.
export default defineConfig({
  ...online,
  testDir: "tests/join-pictures",
});
