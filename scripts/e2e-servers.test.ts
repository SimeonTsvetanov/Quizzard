// The e2e servers are started so that Playwright's stop reaches them (scripts/e2e-servers.ts): as the tool itself in
// its package's folder, never behind `pnpm`, and with a stop that asks first.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STOP, previewServer, workerServer } from "./e2e-servers.ts";

const ROOT = join(import.meta.dirname, "..");

describe("the servers of an e2e run", () => {
  it.each([["the preview", previewServer(4274)], ["the relay", workerServer("agents", "--port 8789")], ["the rooms", workerServer("rooms", "--port 8787")]])("%s is the tool itself, found in its package's folder, and is asked to stop before it is killed", (_name, server) => {
    expect(server.command).toMatch(/^node node_modules\/[\w/.-]+\.js /);
    expect(server.command).not.toMatch(/\bpnpm\b|\bnpx\b/);
    expect(existsSync(join(server.cwd, server.command.split(" ")[1] ?? "missing"))).toBe(true);
    expect(server.gracefulShutdown).toEqual({ signal: "SIGTERM", timeout: 10_000 });
    expect(server.gracefulShutdown).toBe(STOP);
  });

  it("the preview runs what the app's own `preview` script runs, on the port asked for and no other", () => {
    const scripts: unknown = Reflect.get(JSON.parse(readFileSync(join(ROOT, "app/package.json"), "utf8")) as object, "scripts");
    expect(scripts).toMatchObject({ preview: "vite preview" });
    expect(previewServer("4173").command).toBe("node node_modules/vite/bin/vite.js preview --port 4173 --strictPort");
    expect(previewServer(4173).cwd).toBe(join(ROOT, "app"));
  });

  it("a Worker runs `wrangler dev` in its service's folder with what the run adds", () => {
    const relay = workerServer("agents", "--port 8789 --var RATE_LIMITS:off");
    expect(relay.command).toBe("node node_modules/wrangler/bin/wrangler.js dev --port 8789 --var RATE_LIMITS:off");
    expect(relay.cwd).toBe(join(ROOT, "services/agents"));
  });

  it("no Playwright config starts a server behind pnpm any more", () => {
    for (const config of ["playwright.config.ts", "playwright.online.config.ts", "playwright.agents.config.ts", "playwright.docs.config.ts", "playwright.screenshots.config.ts"]) {
      const text = readFileSync(join(ROOT, config), "utf8");
      expect(text, config).not.toMatch(/command:\s*[`"']pnpm /);
      expect(text, config).not.toMatch(/=\s*\[\s*`pnpm /);
    }
  });
});
