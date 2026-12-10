// The tool pages and the share pictures stay out of the service worker's precache (scripts/precache.ts; docs/languages/PLAN.md
// P-06, SEO pass S-03).
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, matchesGlob } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../app.config.ts";
import { checkShareCardsNotPrecached, checkToolPagesNotPrecached, precacheUrls, precachedToolPageFiles, shareCardGlobIgnores, toolPageGlobIgnores } from "./precache.ts";

/** Returns true when Workbox would leave `file` out: one of the ignore patterns matches it. */
const isIgnored = (file: string): boolean => toolPageGlobIgnores(app).some((pattern) => matchesGlob(file, pattern));

/** A built worker's precache list as vite-plugin-pwa writes it. */
const worker = (urls: readonly string[]): string => `define(["./workbox-abc"],(function(e){"use strict";e.precacheAndRoute([${urls.map((u, i) => `{url:"${u}",revision:${i % 2 ? "null" : `"r${String(i)}"`}}`).join(",")}],{ignoreURLParametersMatching:[/.*/]})}));`;

describe("globIgnores of the tool pages", () => {
  it("leaves out every tool page in every language and its pictures", () => {
    for (const { slug } of app.toolPages) {
      for (const file of [`${slug}/index.html`, `bg/${slug}/index.html`, `de/${slug}/index.html`, `${slug}/stage-light.webp`, `${slug}/teams-result-dark.webp`, `${slug}/stage-light-bg.webp`, `${slug}/teams-result-dark-de.webp`]) expect(isIgnored(file), file).toBe(true);
    }
  });

  it("keeps Home in every language, its manifests, the policy pages, the 404 page and Home's own pictures", () => {
    for (const file of ["index.html", "bg/index.html", "bg/manifest.json", "de/index.html", "de/manifest.json", "terms/index.html", "tools/index.html", "404.html", "how-it-works/make-light-de.webp", "assets/index-abc.js"]) {
      expect(isIgnored(file), file).toBe(false);
    }
  });
});

describe("globIgnores of the share pictures", () => {
  const isShareCard = (file: string): boolean => shareCardGlobIgnores().some((pattern) => matchesGlob(file, pattern));

  it("leaves out og-image.png and every per-page picture below og/", () => {
    for (const file of ["og-image.png", "og/home-bg.png", "og/quiz-maker-de.png", "og/answer-sheet-en.png"]) expect(isShareCard(file), file).toBe(true);
  });

  it("keeps the app's icons and Home's pictures", () => {
    for (const file of ["pwa-192x192.png", "favicon-48x48.png", "how-it-works/make-light-de.webp", "bg/index.html"]) expect(isShareCard(file), file).toBe(false);
  });
});

describe("the built worker's precache list", () => {
  const dir = mkdtempSync(join(tmpdir(), "precache-"));
  afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

  it("reads every entry, hashed (revision null) or not, in order", () => {
    expect(precacheUrls(worker(["index.html", "assets/a-1.js", "bg/index.html"]))).toEqual(["index.html", "assets/a-1.js", "bg/index.html"]);
    expect(precacheUrls("self.addEventListener('fetch', () => {});")).toEqual([]);
  });

  it("finds a tool page or its picture in the list, and nothing else", () => {
    expect(precachedToolPageFiles(app, ["index.html", "bg/index.html", "bg/quiz-maker/index.html", "terms/index.html", "team-generator/teams-result-light.webp"])).toEqual(["bg/quiz-maker/index.html", "team-generator/teams-result-light.webp"]);
  });

  it("passes a worker without tool pages and fails one with a tool page, naming it", () => {
    writeFileSync(join(dir, "service-worker.js"), worker(["index.html", "bg/index.html", "terms/index.html"]));
    const passed = checkToolPagesNotPrecached(dir, app);
    expect(passed.isWithinBudget).toBe(true);
    expect(passed.report).toMatch(/PASS.*3 entries/);
    writeFileSync(join(dir, "service-worker.js"), worker(["index.html", "score-keeper/index.html"]));
    const failed = checkToolPagesNotPrecached(dir, app);
    expect(failed.isWithinBudget).toBe(false);
    expect(failed.report).toContain("score-keeper/index.html");
  });

  it("fails a worker whose list it cannot read, so a new plugin format never passes unseen", () => {
    writeFileSync(join(dir, "service-worker.js"), "self.__WB_MANIFEST;");
    expect(checkToolPagesNotPrecached(dir, app).isWithinBudget).toBe(false);
    expect(checkShareCardsNotPrecached(dir).isWithinBudget).toBe(false);
  });

  it("passes a worker without share pictures and fails one with a share picture, naming it", () => {
    writeFileSync(join(dir, "service-worker.js"), worker(["index.html", "pwa-192x192.png", "bg/index.html"]));
    expect(checkShareCardsNotPrecached(dir)).toMatchObject({ isWithinBudget: true, report: expect.stringMatching(/PASS.*3 entries.*no share picture/) as unknown });
    writeFileSync(join(dir, "service-worker.js"), worker(["index.html", "og-image.png", "og/home-bg.png"]));
    const failed = checkShareCardsNotPrecached(dir);
    expect(failed.isWithinBudget).toBe(false);
    expect(failed.report).toContain("og-image.png · og/home-bg.png");
  });
});
