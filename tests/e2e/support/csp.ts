import type { BrowserContext, ConsoleMessage } from "@playwright/test";

// Records the Content-Security-Policy violations of every document a page loads (the `securitypolicyviolation`
// events and the browsers' CSP console errors). A blocked inline style or script often breaks nothing
// visible, so only this list shows it (engineering → security §1).

/** A page, or a whole context: every page it opens (a window the game opens too) is watched. */
type Watched = Pick<BrowserContext, "exposeFunction" | "addInitScript"> & {
  on(event: "console", listener: (message: ConsoleMessage) => void): unknown;
};

/**
 * Starts recording; call before the first `goto`.
 * @param target - the page to watch, or a context to watch all its pages
 * @returns the live list of violations, one line each
 */
export async function watchCsp(target: Watched): Promise<string[]> {
  const violations: string[] = [];
  await target.exposeFunction("reportCspViolation", (text: string) => { violations.push(text); });
  await target.addInitScript(() => {
    const report = (window as unknown as { reportCspViolation: (text: string) => void }).reportCspViolation;
    document.addEventListener("securitypolicyviolation", (event) => {
      report(`${event.effectiveDirective} blocked ${event.blockedURI || "inline"} (${event.sourceFile}:${String(event.lineNumber)})`);
    });
  });
  target.on("console", (message) => {
    if (message.type() === "error" && /Content.Security.Policy/i.test(message.text())) violations.push(message.text());
  });
  return violations;
}
