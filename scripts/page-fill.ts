/**
 * Fills the APP_* tokens of the static page templates in scripts/page-assets (404.html, page.html) from app.config.
 * Used by scripts/generate.ts and by the tests that run a filled page (error-page.test.ts).
 */
import type { AppConfig } from "../app.config.ts";

/**
 * Returns a page template with its internal notes removed and every APP_* token filled.
 * @param text - the template (`<!-- … -->` notes never ship)
 * @param app - the app
 * @param year - the build year, for BUILD_YEAR
 */
export function fillPageTemplate(text: string, app: AppConfig, year: string): string {
  const repoName = app.repo.slice(app.repo.lastIndexOf("/") + 1);
  return (
    text
      .replace(/<!--[\s\S]*?-->\s*/g, "")
      .replaceAll("APP_MORE_TOOLS", app.moreTools.replaceAll("&", "&amp;"))
      .replaceAll("/APP_BASE/", app.basePath)
      .replaceAll("APP_NAME", app.name)
      .replaceAll("APP_REPO", repoName)
      // The languages on show, default first: the 404 page picks its language among them (error-page.js).
      .replaceAll("APP_SHOWN_LANGUAGES", app.languages.join(" "))
      // The languages the policy pages are written in, English first: in any other the 404's footer says so (error-page.js).
      .replaceAll("APP_POLICY_LANGUAGES", app.policyLanguages.join(" "))
      .replaceAll("APP_LANG", app.languages[0] ?? "en")
      .replaceAll("APP_URL", app.url)
      .replaceAll("APP_ID", app.id)
      .replaceAll("BUILD_YEAR", year)
  );
}
