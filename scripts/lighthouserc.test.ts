// lighthouserc.json runs Lighthouse three times (DECISIONS 2026-12-10). lhci 0.16.0, the version CI pins, judges an
// assertion without `aggregationMethod` by its best run ("optimistic": @lhci/utils src/assertions.js), which would
// let a gate pass when one run of three does; every assertion names the median instead (DECISIONS 2026-12-11, G-12).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** One assertion: its level and options. */
type Assertion = readonly [string, { readonly aggregationMethod?: string; readonly [option: string]: unknown }];

interface LighthouseConfig {
  readonly ci: { readonly collect: { readonly numberOfRuns: number }; readonly assert: { readonly assertions: Readonly<Record<string, Assertion>> } };
}

const config = JSON.parse(readFileSync(join(import.meta.dirname, "..", "lighthouserc.json"), "utf8")) as LighthouseConfig; // because JSON.parse returns any
const workflow = readFileSync(join(import.meta.dirname, "..", ".github", "workflows", "ci.yml"), "utf8");

describe("lighthouserc.json", () => {
  it("judges every assertion by the median of its runs, never lhci's optimistic default", () => {
    expect(config.ci.collect.numberOfRuns).toBe(3);
    const assertions = Object.entries(config.ci.assert.assertions);
    expect(assertions.length).toBeGreaterThanOrEqual(8);
    for (const [name, [, options]] of assertions) expect(options.aggregationMethod, name).toBe("median");
  });

  it("is read by the lhci version whose default was checked (0.16.0)", () => {
    expect(workflow).toContain("@lhci/cli@0.16.0");
  });
});
