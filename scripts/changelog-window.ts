// Which releases What's new shows (generate.ts → app/src/generated/changelog.json).

/** One release of CHANGELOG.md as the dialog draws it. */
export interface ChangelogRelease {
  readonly version: string;
  readonly date: string;
  readonly items: readonly string[];
}

/** The fewest releases What's new shows, when the changelog has that many. */
export const CHANGELOG_MIN_RELEASES = 3;

/** "0.58.3" → "0.58": the feature release a version belongs to; a heading that is no version stands alone. */
function line(version: string): string {
  const match = /^(\d+)\.(\d+)\./.exec(version);
  return match ? `${match[1] ?? ""}.${match[2] ?? ""}` : version;
}

/**
 * The releases What's new shows, newest first: every release of the newest feature line (0.58.3 … 0.58.0), and older
 * ones until there are {@link CHANGELOG_MIN_RELEASES}. A feature release stays on show while its fixes come out:
 * with a plain "latest three", the three small releases of 2026-12-10 would have pushed 0.58.0 — German — out of the
 * dialog on the day it came out (DECISIONS 2026-12-10).
 */
export function changelogWindow(releases: readonly ChangelogRelease[]): readonly ChangelogRelease[] {
  const newest = releases[0];
  if (!newest) return [];
  const sameLine = releases.findIndex((release) => line(release.version) !== line(newest.version));
  const ofLine = sameLine === -1 ? releases.length : sameLine;
  return releases.slice(0, Math.max(ofLine, CHANGELOG_MIN_RELEASES));
}
