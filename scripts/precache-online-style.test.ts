// The online host's stylesheet stays out of the service worker's precache with its chunk (scripts/precache-online.ts;
// docs/online/PLAN.md fence 2): the globIgnores match it and no other stylesheet, and a precached stylesheet with the
// host's own rules is online code, whatever the bundler named it.
import { matchesGlob } from "node:path";
import { describe, expect, it } from "vitest";
import { ONLINE_STYLE_MARK, onlineHostGlobIgnores, precachedOnlineFiles } from "./precache-online.ts";

const isIgnored = (file: string): boolean => onlineHostGlobIgnores().some((pattern) => matchesGlob(file, pattern));

describe("the online host's stylesheet in the precache", () => {
  it("is left out by name; the Play chunk's stylesheets (the button's notes among them) are kept", () => {
    expect(isIgnored("assets/online-host-C7k7qTgh.css")).toBe(true);
    for (const file of ["assets/miniapp-quiz-run-abc.css", "assets/online-switch-abc.css", "assets/index-abc.css"]) expect(isIgnored(file), file).toBe(false);
  });

  it("is online code by its rules under any name", () => {
    const files: Readonly<Record<string, string>> = { "assets/a.css": ".qp-online-note{}", "assets/b.css": `${ONLINE_STYLE_MARK}{display:grid}` };
    expect(precachedOnlineFiles(["assets/a.css", "assets/b.css"], (url) => files[url] ?? "")).toEqual(["assets/b.css"]);
  });
});
