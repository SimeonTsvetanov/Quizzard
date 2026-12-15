// The online host's chunk stays out of the service worker's precache (scripts/precache-online.ts; docs/online/PLAN.md
// fence 2): its globIgnores match it and nothing else, and the build check fails a worker that names online code.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, matchesGlob } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { ONLINE_MARK, checkOnlineHostNotPrecached, onlineHostGlobIgnores, precachedOnlineFiles } from "./precache-online.ts";

/** A built worker's precache list as vite-plugin-pwa writes it. */
const worker = (urls: readonly string[]): string => `define(["./workbox-abc"],(function(e){"use strict";e.precacheAndRoute([${urls.map((u) => `{url:"${u}",revision:null}`).join(",")}],{ignoreURLParametersMatching:[/.*/]})}));`;

const isIgnored = (file: string): boolean => onlineHostGlobIgnores().some((pattern) => matchesGlob(file, pattern));

describe("globIgnores of the online host", () => {
  it("leaves out the online host's chunk", () => {
    expect(isIgnored("assets/miniapp-quiz-online-host-BDtiP40R.js")).toBe(true);
  });

  it("keeps the quiz's other chunks, the Play chunk among them", () => {
    for (const file of ["assets/miniapp-quiz-main-abc.js", "assets/miniapp-quiz-run-abc.js", "assets/miniapp-quiz-online-abc.js", "assets/host-abc.js", "index.html"]) expect(isIgnored(file), file).toBe(false);
  });
});

describe("online code in the precache", () => {
  const files: Readonly<Record<string, string>> = { "assets/a.js": "plain", "assets/b.js": `x("${ONLINE_MARK}")`, "index.html": ONLINE_MARK };

  it("is the host's chunk by its name, or a script holding the mark", () => {
    const urls = ["index.html", "assets/a.js", "assets/b.js", "assets/miniapp-quiz-online-host-1.js"];
    expect(precachedOnlineFiles(urls, (url) => files[url] ?? "")).toEqual(["assets/b.js", "assets/miniapp-quiz-online-host-1.js"]);
  });
});

describe("the build check", () => {
  const dir = mkdtempSync(join(tmpdir(), "precache-online-"));
  mkdirSync(join(dir, "assets"));
  writeFileSync(join(dir, "assets", "a.js"), "plain");
  afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

  it("fails a build without the chunk, so a changed name never leaves the globIgnores matching nothing", () => {
    writeFileSync(join(dir, "service-worker.js"), worker(["index.html", "assets/a.js"]));
    expect(checkOnlineHostNotPrecached(dir)).toMatchObject({ isWithinBudget: false, report: expect.stringContaining("has no assets/miniapp-quiz-online-host-*.js") as unknown });
  });

  it("passes a worker that leaves the chunk out and fails one that names it", () => {
    writeFileSync(join(dir, "assets", "miniapp-quiz-online-host-1.js"), `x("${ONLINE_MARK}")`);
    writeFileSync(join(dir, "service-worker.js"), worker(["index.html", "assets/a.js"]));
    expect(checkOnlineHostNotPrecached(dir)).toMatchObject({ isWithinBudget: true, report: expect.stringMatching(/PASS.*2 entries.*no online code/) as unknown });
    writeFileSync(join(dir, "service-worker.js"), worker(["index.html", "assets/a.js", "assets/miniapp-quiz-online-host-1.js"]));
    const failed = checkOnlineHostNotPrecached(dir);
    expect(failed.isWithinBudget).toBe(false);
    expect(failed.report).toContain("assets/miniapp-quiz-online-host-1.js");
  });

  it("fails a worker whose list it cannot read", () => {
    writeFileSync(join(dir, "service-worker.js"), "self.__WB_MANIFEST;");
    expect(checkOnlineHostNotPrecached(dir).isWithinBudget).toBe(false);
  });
});
