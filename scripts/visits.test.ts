// The visit count (scripts/visits.ts): an empty token leaves no trace in a page, and a person who said no is not counted.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { app } from "../app.config.ts";
import { BEACON_SCRIPT, BEACON_TARGET, visitsScript, visitsTag, withVisitsCsp } from "./visits.ts";

const on = { ...app, analytics: { cloudflareToken: "0123456789abcdef" } };
const off = { ...app, analytics: { cloudflareToken: "" } };
const page = (csp: string): string => `<meta http-equiv="Content-Security-Policy" content="${csp}" />`;
const source = readFileSync(join(import.meta.dirname, "page-assets", "visits.js"), "utf8");

/** Runs the loader as a page would; returns the addresses of the scripts it added. */
function scriptsAdded({ saved = null, host = "quizmage.com", ...browser }: { saved?: string | null; host?: string; globalPrivacyControl?: boolean; doNotTrack?: string; webdriver?: boolean }): string[] {
  const added: string[] = [];
  runInNewContext(visitsScript(source, on), {
    localStorage: { getItem: (key: string) => (key === "quizzard:v1:visits" ? saved : null) },
    navigator: { onLine: true, ...browser },
    location: { host },
    document: { readyState: "complete", createElement: () => ({ dataset: {} }), head: { append: (script: { src: string }) => { added.push(script.src); } } },
  });
  return added;
}

describe("visit count", () => {
  it("leaves a page as it is without a token", () => {
    expect(visitsTag(off)).toBe("");
    expect(withVisitsCsp(page("script-src 'self'"), off)).toBe(page("script-src 'self'"));
  });

  it("opens the CSP for Cloudflare's one script and one address only", () => {
    expect(withVisitsCsp(page("default-src 'self'; script-src 'self'; connect-src 'self' https://a.example"), on))
      .toBe(page(`default-src 'self'; script-src 'self' ${BEACON_SCRIPT}; connect-src 'self' https://a.example ${BEACON_TARGET}`));
    expect(withVisitsCsp(page("default-src 'self'; script-src 'self'"), on))
      .toBe(page(`default-src 'self'; script-src 'self' ${BEACON_SCRIPT}; connect-src 'self' ${BEACON_TARGET}`));
  });

  it("counts only a person who said yes, on the site itself", () => {
    expect(scriptsAdded({ saved: '"on"' })).toEqual([BEACON_SCRIPT]);
    expect(scriptsAdded({})).toEqual([]);
    expect(scriptsAdded({ saved: '"off"' })).toEqual([]);
    expect(scriptsAdded({ saved: '"on"', globalPrivacyControl: true })).toEqual([]);
    expect(scriptsAdded({ saved: '"on"', doNotTrack: "1" })).toEqual([]);
    expect(scriptsAdded({ saved: '"on"', webdriver: true })).toEqual([]);
    expect(scriptsAdded({ saved: '"on"', host: "localhost:4173" })).toEqual([]);
  });
});
