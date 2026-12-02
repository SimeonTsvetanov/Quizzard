// `pnpm mascot:check` (scripts/mascot-check.ts): the command line around the player's mascot validator. The rules
// themselves are tested with the validator (miniapps/quiz/packages/player/test/heroes/check.test.ts).
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { formatReports, reportsHaveErrors } from "../miniapps/quiz/packages/player/src/heroes/check/index.ts";
import { readOptions, run } from "./mascot-check.ts";

const ART = new URL("../miniapps/quiz/packages/player/src/heroes/art/", import.meta.url).pathname;

describe("mascot-check", () => {
  it("with no arguments checks every registered mascot and the registry: no error", () => {
    const reports = run([]);
    expect(reportsHaveErrors(reports), formatReports(reports).join("\n")).toBe(false);
    expect(reports.length).toBeGreaterThanOrEqual(9);
  });

  it("checks one registered drawing by its path", () => {
    const [report] = run([join(ART, "stichy.svg")]);
    expect(report?.id).toBe("stichy");
    expect(report?.findings).toEqual([]);
  });

  it("checks a new drawing with its additions and its entry (JSON or the TypeScript literal)", () => {
    const folder = mkdtempSync(join(tmpdir(), "mascot-check-"));
    const write = (name: string, text: string): string => {
      writeFileSync(join(folder, name), text);
      return join(folder, name);
    };
    const svg = write("teddy.svg", readFileSync(join(ART, "stichy.svg"), "utf8"));
    const entry = write("entry.ts", '{ id: "teddy", family: "bear", name: "Teddy" },');
    const paint = write("paint.css", ".t-x{fill:#fff}");
    const [report] = run([svg, "--entry", entry, "--paint", paint]);
    rmSync(folder, { recursive: true });
    expect(report?.id).toBe("teddy");
    expect(report?.findings.map((finding) => `${finding.severity} ${finding.rule}`)).toEqual(["error token"]);
  });

  it("reads its options and refuses what it does not know", () => {
    expect(readOptions(["a.svg", "--paint", "p.css", "--palette", "q.css", "--entry", "e.json"])).toEqual({ svg: "a.svg", paint: "p.css", palette: "q.css", entry: "e.json" });
    expect(() => readOptions(["a.svg", "--colour", "x"])).toThrow(/unknown option --colour/);
    expect(() => readOptions(["a.svg", "--paint"])).toThrow(/--paint needs a file/);
    expect(() => readOptions(["a.svg", "b.svg"])).toThrow(/one drawing at a time/);
  });
});
