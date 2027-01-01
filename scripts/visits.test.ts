// The visit count (scripts/visits.ts): off leaves no trace in a page, only the page and the site before are sent, and a
// person who said no is not counted.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { app } from "../app.config.ts";
import { visitsScript, visitsTag, withVisitsCsp } from "./visits.ts";

const VISITS = "https://rooms.example/visit";
const on = { ...app, analytics: { visits: VISITS } };
const off = { ...app, analytics: { visits: "" } };
const page = (csp: string): string => `<meta http-equiv="Content-Security-Policy" content="${csp}" />`;
const source = readFileSync(join(import.meta.dirname, "page-assets", "visits.js"), "utf8");

interface Opened { saved?: string; host?: string; path?: string; referrer?: string; hidden?: boolean; globalPrivacyControl?: boolean; doNotTrack?: string }

/** Runs the script as a page would; returns what it sent, and where. */
function sent({ saved, host = "quizmage.com", path = "/", referrer = "", hidden = false, ...browser }: Opened): [string, unknown][] {
  const out: [string, unknown][] = [];
  const shown: (() => void)[] = [];
  runInNewContext(visitsScript(source, on), {
    URL,
    localStorage: { getItem: (key: string) => { if (saved === "blocked") throw new Error("SecurityError"); return key === "quizzard:v1:visits" ? saved ?? null : null; } },
    navigator: { onLine: true, ...browser },
    location: { host, hostname: host, pathname: path, search: "?name=Anna", hash: "#/teams" },
    document: { readyState: "complete", referrer, visibilityState: hidden ? "hidden" : "visible", addEventListener: (_type: string, listener: () => void) => { shown.push(listener); } },
    fetch: (url: string, { body }: { body: string }) => { out.push([url, JSON.parse(body)]); return Promise.resolve(); },
  });
  if (hidden) expect(out).toEqual([]);
  for (const listener of shown) listener();
  return out;
}

describe("visit count", () => {
  it("leaves a page as it is when it is off", () => {
    expect(visitsTag(off)).toBe("");
    expect(withVisitsCsp(page("script-src 'self'"), off)).toBe(page("script-src 'self'"));
  });

  it("opens a static page's CSP for the count's one address only", () => {
    expect(withVisitsCsp(page("default-src 'self'"), on)).toBe(page(`default-src 'self'; connect-src 'self' ${VISITS}`));
  });

  it("sends the page and the site before, never what follows ? or #", () => {
    expect(sent({ path: "/bg/index.html", referrer: "https://www.google.com/search?q=secret" })).toEqual([[VISITS, { page: "/bg/", from: "www.google.com" }]]);
    expect(sent({ referrer: "https://quizmage.com/privacy/" })).toEqual([[VISITS, { page: "/", from: "" }]]);
  });

  it("counts a page loaded out of sight when it is shown", () => {
    expect(sent({ hidden: true })).toEqual([[VISITS, { page: "/", from: "" }]]);
  });

  it("sends nothing after a no, or anywhere but on the site", () => {
    expect(sent({ saved: '"off"' })).toEqual([]);
    expect(sent({ saved: "blocked" })).toEqual([]); // storage that cannot be read may hide a "no"
    expect(sent({ globalPrivacyControl: true })).toEqual([]);
    expect(sent({ doNotTrack: "1" })).toEqual([]);
    expect(sent({ host: "localhost:4173" })).toEqual([]);
  });
});
