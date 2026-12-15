// The marking probe page (online PLAN ON-07a) lives in the e2e build only: app/test/vite.e2e.config.ts builds it into
// app/test/dist/probe/. These tests pin that the production build never has it — no production config or shell module
// names it, and a production build on disk (app/dist, when one exists) holds no probe folder and no probe code.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const APP = fileURLToPath(new URL("../", import.meta.url));
const DIST = join(APP, "dist");

/** Strings only the probe has: its module's export, its page's marker and the attribute it sets once drawn. */
const PROBE_MARKS = ["marking-probe", "data-probe-ready", "mountMarkingProbe"] as const;

/** Every file under a folder, as full paths. */
function filesUnder(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
}

/** The probe marks a text names. */
function marksIn(text: string): string[] {
  return PROBE_MARKS.filter((mark) => text.includes(mark));
}

describe("the marking probe page stays out of production", () => {
  it("no production config names it", () => {
    for (const config of ["vite.config.ts", "vite.mascots.config.ts"]) {
      expect(marksIn(readFileSync(join(APP, config), "utf8")), config).toEqual([]);
    }
  });

  it("no shell module imports it", () => {
    const named = filesUnder(join(APP, "src")).filter((file) => /\.(ts|css|html)$/.test(file) && marksIn(readFileSync(file, "utf8")).length > 0);
    expect(named).toEqual([]);
  });

  it.runIf(existsSync(DIST))("a production build on disk has no probe folder and no probe code", () => {
    expect(existsSync(join(DIST, "probe"))).toBe(false);
    const withProbe = filesUnder(DIST).filter((file) => /\.(js|css|html|txt|json)$/.test(file) && marksIn(readFileSync(file, "utf8")).length > 0);
    expect(withProbe).toEqual([]);
  });
});
