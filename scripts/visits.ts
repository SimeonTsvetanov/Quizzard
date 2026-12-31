/**
 * The site's own visit count (docs/DECISIONS.md 2026-12-31): what the build writes into the app's pages and the static
 * pages while app.config `analytics.visits` is set, and nothing when it is empty. The other end is the `POST /visit` of
 * services/rooms (src/visit.ts). The phone page of an online game (/join), the mascots page, the 404 and an exported quiz
 * never count.
 */
import type { AppConfig } from "../app.config.ts";

/** The page's own script, written by scripts/generate.ts from scripts/page-assets/visits.js. */
export const VISITS_FILE = "visits.js";

/** Whether this build counts visits. */
export function countsVisits(app: Pick<AppConfig, "analytics">): boolean {
  return app.analytics.visits !== "";
}

/** Returns the script tag for a page's head, or "" when the build counts nothing. */
export function visitsTag(app: Pick<AppConfig, "analytics" | "basePath">): string {
  return countsVisits(app) ? `<script src="${app.basePath}${VISITS_FILE}" defer></script>` : "";
}

/**
 * Returns a static page's HTML with the count's one address allowed in its CSP, unchanged when the build counts nothing.
 * The app's own pages need none: their `connect-src` has the room server already (app.config `csp.connect`).
 * @param html - a page whose CSP has no `connect-src`, so it falls back to `default-src 'self'`
 */
export function withVisitsCsp(html: string, app: Pick<AppConfig, "analytics">): string {
  if (!countsVisits(app)) return html;
  const policy = /(<meta http-equiv="Content-Security-Policy" content=")([^"]*)(")/;
  const csp = policy.exec(html)?.[2];
  if (csp === undefined || csp.includes("connect-src")) throw new Error("VISITS_CSP: expected a Content-Security-Policy tag without a connect-src.");
  return html.replace(policy, (_all, open: string, rules: string, close: string) => `${open}${rules}; connect-src 'self' ${app.analytics.visits}${close}`);
}

/**
 * Returns the script's text with the app's values filled in.
 * @param source - scripts/page-assets/visits.js
 */
export function visitsScript(source: string, app: Pick<AppConfig, "analytics" | "id" | "url">): string {
  return source
    .replaceAll("APP_ID", app.id)
    .replaceAll("APP_HOST", new URL(app.url).host)
    .replaceAll("VISITS_URL", app.analytics.visits);
}
