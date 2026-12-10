import { describe, expect, it } from "vitest";
import { CHANGELOG_MIN_RELEASES, changelogWindow, type ChangelogRelease } from "./changelog-window.ts";

const releases = (...versions: string[]): ChangelogRelease[] => versions.map((version) => ({ version, date: "2026-12-10", items: [`News of ${version}`] }));
const shown = (...versions: string[]): string[] => changelogWindow(releases(...versions)).map((release) => release.version);

describe("the releases What's new shows", () => {
  it("keeps a feature release on show while its fixes come out", () => {
    expect(shown("0.58.3", "0.58.2", "0.58.1", "0.58.0", "0.57.0", "0.56.0")).toEqual(["0.58.3", "0.58.2", "0.58.1", "0.58.0"]);
  });

  it("shows three releases when the newest line has fewer", () => {
    expect(shown("0.59.0", "0.58.3", "0.58.2", "0.58.1")).toEqual(["0.59.0", "0.58.3", "0.58.2"]);
    expect(shown("0.58.1", "0.58.0", "0.57.0", "0.56.0")).toEqual(["0.58.1", "0.58.0", "0.57.0"]);
    expect(CHANGELOG_MIN_RELEASES).toBe(3);
  });

  it("shows what there is when the changelog is shorter, and nothing for an empty one", () => {
    expect(shown("0.1.1", "0.1.0")).toEqual(["0.1.1", "0.1.0"]);
    expect(shown()).toEqual([]);
  });

  it("does not take 0.5.x for 0.58.x, nor 1.58.x for 0.58.x", () => {
    expect(shown("0.58.0", "0.5.9", "0.5.8", "0.5.7")).toEqual(["0.58.0", "0.5.9", "0.5.8"]);
    expect(shown("1.58.0", "0.58.3", "0.58.2", "0.58.1")).toEqual(["1.58.0", "0.58.3", "0.58.2"]);
  });

  it("lets a heading that is no version stand alone", () => {
    expect(shown("Unreleased", "0.58.3", "0.58.2", "0.58.1")).toEqual(["Unreleased", "0.58.3", "0.58.2"]);
  });
});
