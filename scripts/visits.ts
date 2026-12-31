/**
 * Anonymous visit counting (Cloudflare Web Analytics; docs/DECISIONS.md 2026-12-31): what the build writes into the app's
 * pages and the static pages while app.config `analytics.cloudflareToken` is set, and nothing when it is empty.
 * The phone page of an online game (/join), the mascots page, the 404 and an exported quiz never count.
 */
import type { AppConfig } from "../app.config.ts";

/** Where Cloudflare's script comes from (CSP script-src): this one file, not the whole host. */
export const BEACON_SCRIPT = "https://static.cloudflareinsights.com/beacon.min.js";
/** Where the script sends its count (CSP connect-src). */
export const BEACON_TARGET = "https://cloudflareinsights.com/cdn-cgi/rum";
/** The page's own loader, written by scripts/generate.ts from scripts/page-assets/visits.js. */
export const VISITS_FILE = "visits.js";

/** Whether this build counts visits. */
export function countsVisits(app: Pick<AppConfig, "analytics">): boolean {
  return app.analytics.cloudflareToken !== "";
}

/** Returns the loader's script tag for a page's head, or "" when the build counts nothing. */
export function visitsTag(app: Pick<AppConfig, "analytics" | "basePath">): string {
  return countsVisits(app) ? `<script src="${app.basePath}${VISITS_FILE}" defer></script>` : "";
}

/**
 * Returns the page's CSP with the two addresses the counting needs, unchanged when the build counts nothing.
 * @param html - a page whose CSP has `script-src 'self'` and may have a `connect-src`
 * @remarks Without a `connect-src` the page falls back to `default-src 'self'`; one is added, so nothing else opens up.
 */
export function withVisitsCsp(html: string, app: Pick<AppConfig, "analytics">): string {
  if (!countsVisits(app)) return html;
  const policy = /(<meta http-equiv="Content-Security-Policy" content=")([^"]*)(")/;
  if (!policy.test(html)) throw new Error("VISITS_CSP: the page has no Content-Security-Policy tag to add the counting to.");
  return html.replace(policy, (_all, open: string, csp: string, close: string) => {
    const scripts = csp.replace(/script-src [^;]*/, (rule) => `${rule} ${BEACON_SCRIPT}`);
    const all = scripts.includes('connect-src ')
      ? scripts.replace(/connect-src [^;]*/, (rule) => `${rule} ${BEACON_TARGET}`)
      : `${scripts}; connect-src 'self' ${BEACON_TARGET}`;
    return `${open}${all}${close}`;
  });
}

/**
 * Returns the loader's text with the app's values filled in.
 * @param source - scripts/page-assets/visits.js
 */
export function visitsScript(source: string, app: Pick<AppConfig, "analytics" | "id" | "url">): string {
  return source
    .replaceAll("APP_ID", app.id)
    .replaceAll("APP_HOST", new URL(app.url).host)
    .replaceAll("BEACON_SCRIPT", BEACON_SCRIPT)
    .replaceAll("SITE_TOKEN", app.analytics.cloudflareToken);
}
