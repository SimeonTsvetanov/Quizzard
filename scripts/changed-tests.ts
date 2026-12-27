// Runs the unit tests of what changed, and only those (DECISIONS 2026-12-27): the test files that changed themselves
// and the ones that import a changed file directly. Compared with `--base <ref>` (default: origin/main), including
// what is not committed yet. The whole suite is `pnpm verify:all`.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const TEST_FILE = /^(?:packages\/[^/]+\/test|miniapps\/[^/]+\/packages\/[^/]+\/test|app\/src|app\/build|scripts)\/.*\.test\.ts$/;
const IMPORT = /(?:from\s+|import\s*\(\s*|import\s+)["'](\.[^"']+)["']/g;

/** The files a test imports by a relative path, as paths from the repo's root. */
export function importsOf(file: string, source: string): string[] {
  return [...source.matchAll(IMPORT)].map(([, path = ""]) => normalize(join(dirname(file), path)).replaceAll("\\", "/"));
}

/** The test files to run for `changed`: themselves changed, or importing a changed file directly. */
export function testsFor(changed: readonly string[], tests: readonly string[], read: (file: string) => string): string[] {
  const set = new Set(changed);
  return tests.filter((test) => set.has(test) || importsOf(test, read(test)).some((path) => set.has(path)));
}

function git(...args: string[]): string[] {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).split("\n").filter(Boolean);
}

function main(): void {
  const at = process.argv.indexOf("--base");
  const base = at > 0 ? (process.argv[at + 1] ?? "") : "origin/main";
  const changed = [...git("diff", "--name-only", base), ...git("ls-files", "--others", "--exclude-standard")];
  const all = git("ls-files", "--cached", "--others", "--exclude-standard").filter((file) => TEST_FILE.test(file) && existsSync(file));
  const files = testsFor(changed, all, (file) => readFileSync(file, "utf8"));
  console.log(`${String(changed.length)} changed files since ${base}: ${String(files.length)} of ${String(all.length)} unit test files`);
  if (files.length === 0) return;
  process.exitCode = spawnSync("pnpm", ["exec", "vitest", "run", ...files], { stdio: "inherit" }).status ?? 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
