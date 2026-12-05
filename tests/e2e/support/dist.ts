import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { app } from "../../../app.config.ts";

// The preview server serves the e2e build (app/test/dist: the shipped tools + the routing probe + Home fixtures). A test
// about what users see on Home — exactly the shipped tools — serves the production build (app/dist) instead, file by file.

/** The production build's folder; `pnpm build` writes it next to the e2e build. */
const DIST = fileURLToPath(new URL("../../../app/dist/", import.meta.url));

/**
 * Answers every request of the page under the app's base path from the production build (app/dist).
 * @param page - the page, before its first `goto`
 * @param baseURL - the project's base URL (`http://localhost:4173/Quizzard/`)
 */
export async function serveProductionBuild(page: Page, baseURL: string | undefined): Promise<void> {
  await page.route(`${baseURL ?? ""}**`, async (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname).slice(
      app.basePath.length,
    );
    const file = join(DIST, path);
    const target =
      existsSync(file) && statSync(file).isDirectory() ? join(file, "index.html") : file;
    if (existsSync(target)) await route.fulfill({ path: target });
    else await route.fulfill({ status: 404 });
  });
}
