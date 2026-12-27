import { expect, test } from "vitest";
import { testsFor } from "./changed-tests.ts";

const SOURCES: Record<string, string> = {
  "scripts/a.test.ts": 'import { a } from "./a.ts";',
  "scripts/b.test.ts": 'import { b } from "./b.ts";',
  "app/src/ui/c.test.ts": 'const c = await import("../../../scripts/a.ts");',
};

test("only the changed tests and those that import a changed file directly run", () => {
  const run = (...changed: string[]) => testsFor(changed, Object.keys(SOURCES), (file) => SOURCES[file] ?? "");
  expect(run("scripts/a.ts")).toEqual(["scripts/a.test.ts", "app/src/ui/c.test.ts"]);
  expect(run("scripts/b.test.ts")).toEqual(["scripts/b.test.ts"]);
  expect(run("docs/SPEC.md")).toEqual([]);
});
