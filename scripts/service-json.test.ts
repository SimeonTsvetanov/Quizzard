import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { app } from "../app.config.ts";

/** Returns the version a JSON file of the repo's root names. */
function version(file: string): unknown {
  return (JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), "utf8")) as { version?: unknown }).version;
}

// service.json stood at 0.26.0 until 0.85.0 (DECISIONS 2026-12-27).
it("names one version in app.config.ts, package.json and service.json", () => {
  expect([version("package.json"), version("service.json")]).toEqual([app.version, app.version]);
});
