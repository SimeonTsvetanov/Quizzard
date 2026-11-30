import type { Page } from "@playwright/test";

// Records the Content-Security-Policy violations of every document a page loads (the `securitypolicyviolation`
// events and the browsers' CSP console errors). A blocked inline style or script often breaks nothing
// visible, so only this list shows it (engineering → security §1).

/**
 * Starts recording; call before the first `goto`.
 * @param page - the page to watch
 * @returns the live list of violations, one line each
 */
export async function watchCsp(page: Page): Promise<string[]> {
  const violations: string[] = [];
  await page.exposeFunction("reportCspViolation", (text: string) => { violations.push(text); });
  await page.addInitScript(() => {
    const report = (window as unknown as { reportCspViolation: (text: string) => void }).reportCspViolation;
    document.addEventListener("securitypolicyviolation", (event) => {
      report(`${event.effectiveDirective} blocked ${event.blockedURI || "inline"} (${event.sourceFile}:${String(event.lineNumber)})`);
    });
  });
  page.on("console", (message) => {
    if (message.type() === "error" && /Content.Security.Policy/i.test(message.text())) violations.push(message.text());
  });
  return violations;
}
