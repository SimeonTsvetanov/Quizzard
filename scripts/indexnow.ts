/**
 * Tells IndexNow (Bing, Yandex and the other engines that share it; not Google) which pages of the
 * live site to read again: every page of the sitemap (`sitePaths`, scripts/site-pages.ts). Run by the deploy workflow after a deploy:
 * `node scripts/indexnow.ts`. It never fails a deploy — a refusal is printed as a warning — because
 * the site is already live and the engines also find the pages through the sitemap.
 */
import { app as config, type AppConfig } from "../app.config.ts";
import { indexNowRequest } from "./seo.ts";
import { sitePaths } from "./site-pages.ts";

const app: AppConfig = config;
const ENDPOINT = "https://api.indexnow.org/indexnow";

/** Prints a GitHub Actions warning (a plain line elsewhere); the text is escaped so it cannot start a workflow command. */
const warn = (message: string): void => {
  console.log(`::warning title=IndexNow::${message.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A")}`);
};

try {
  const request = indexNowRequest(app, sitePaths(app).map((path) => `${app.url}${path}`));
  if (request === undefined) console.log("indexnow: no key in app.config.seo.indexNowKey — nothing sent.");
  else {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(20_000),
    });
    // 200 = received, 202 = received, key check pending (indexnow.org).
    if (response.status === 200 || response.status === 202) console.log(`indexnow: ${String(request.urlList.length)} URLs sent (${String(response.status)}).`);
    else warn(`${ENDPOINT} answered ${String(response.status)} for ${String(request.urlList.length)} URLs: ${(await response.text()).slice(0, 200)}`);
  }
} catch (error: unknown) {
  warn(error instanceof Error ? error.message : String(error));
}
