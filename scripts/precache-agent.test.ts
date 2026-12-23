// The chunk of "Connect an assistant" stays out of the service worker's precache (scripts/precache-agent.ts;
// docs/agents/PLAN.md fence 2): its globIgnores match it, its stylesheet and nothing else, and the build check fails a
// worker that names the assistant's code.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, matchesGlob } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { AGENT_MARK, AGENT_STYLE_MARK, agentGlobIgnores, checkAgentNotPrecached, precachedAgentFiles } from "./precache-agent.ts";

/** A built worker's precache list as vite-plugin-pwa writes it. */
const worker = (urls: readonly string[]): string => `define(["./workbox-abc"],(function(e){"use strict";e.precacheAndRoute([${urls.map((u) => `{url:"${u}",revision:null}`).join(",")}],{ignoreURLParametersMatching:[/.*/]})}));`;

const isIgnored = (file: string): boolean => agentGlobIgnores().some((pattern) => matchesGlob(file, pattern));

describe("globIgnores of the assistant's chunk", () => {
  it("leave out the chunk and its stylesheet", () => {
    for (const file of ["assets/miniapp-quiz-agent-Bx-iWLkb.js", "assets/agent-DvUkOOV0.css"]) expect(isIgnored(file), file).toBe(true);
  });

  it("keep the quiz's other files, the shared sheet's stylesheet among them", () => {
    for (const file of ["assets/miniapp-quiz-main-abc.js", "assets/miniapp-quiz-ai-abc.js", "assets/sheet-abc.css", "assets/miniapp-quiz-abc.css", "assets/agent-abc.js", "index.html"]) expect(isIgnored(file), file).toBe(false);
  });
});

describe("the assistant's code in the precache", () => {
  const files: Readonly<Record<string, string>> = { "assets/a.js": "plain", "assets/b.js": `x("${AGENT_MARK}")`, "assets/c.css": `${AGENT_STYLE_MARK}{color:red}`, "assets/d.css": ".quiz-row{}", "index.html": AGENT_MARK };

  it("is the chunk and its stylesheet by their names, a script holding the mark, a stylesheet with the banner's rules", () => {
    const urls = ["index.html", "assets/a.js", "assets/b.js", "assets/c.css", "assets/d.css", "assets/miniapp-quiz-agent-1.js", "assets/agent-1.css"];
    expect(precachedAgentFiles(urls, (url) => files[url] ?? "")).toEqual(["assets/b.js", "assets/c.css", "assets/miniapp-quiz-agent-1.js", "assets/agent-1.css"]);
  });
});

describe("the build check", () => {
  const dir = mkdtempSync(join(tmpdir(), "precache-agent-"));
  mkdirSync(join(dir, "assets"));
  writeFileSync(join(dir, "assets", "a.js"), "plain");
  afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

  it("fails a build without the chunk, so a changed name never leaves the globIgnores matching nothing", () => {
    writeFileSync(join(dir, "service-worker.js"), worker(["index.html", "assets/a.js"]));
    expect(checkAgentNotPrecached(dir)).toMatchObject({ isWithinBudget: false, report: expect.stringContaining("has no assets/miniapp-quiz-agent-*.js") as unknown });
  });

  it("passes a worker that leaves the chunk out and fails one that names it or its stylesheet", () => {
    writeFileSync(join(dir, "assets", "miniapp-quiz-agent-1.js"), `x("${AGENT_MARK}")`);
    writeFileSync(join(dir, "assets", "agent-1.css"), `${AGENT_STYLE_MARK}{}`);
    writeFileSync(join(dir, "service-worker.js"), worker(["index.html", "assets/a.js"]));
    expect(checkAgentNotPrecached(dir)).toMatchObject({ isWithinBudget: true, report: expect.stringMatching(/PASS.*2 entries.*no code of "Connect an assistant"/) as unknown });
    for (const named of ["assets/miniapp-quiz-agent-1.js", "assets/agent-1.css"]) {
      writeFileSync(join(dir, "service-worker.js"), worker(["index.html", "assets/a.js", named]));
      const failed = checkAgentNotPrecached(dir);
      expect(failed.isWithinBudget, named).toBe(false);
      expect(failed.report).toContain(named);
    }
  });

  it("fails a worker whose list it cannot read", () => {
    writeFileSync(join(dir, "service-worker.js"), "self.__WB_MANIFEST;");
    expect(checkAgentNotPrecached(dir).isWithinBudget).toBe(false);
  });
});
