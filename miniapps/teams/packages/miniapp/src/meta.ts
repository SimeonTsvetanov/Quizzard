// The eager description of the Teams mini-app (contract `MiniAppMeta`): Quizmage's Home card,
// route and Settings → Data read it without loading the body; app/ reads its storage area.
import { LANGUAGES, type MiniAppMeta } from "./contract.ts";

/**
 * The Teams mini-app's meta.
 * @remarks
 * - `icon` is a path relative to the host page, not a bundled asset: each host serves its own mark
 *   there (Quizmage: `miniapps/teams.svg`, PLAN T-18) or replaces the field. The standalone site
 *   shows no mini-app icon, so the package ships none and needs no bundler plugin.
 * - `storage` is Teams' own area inside Quizmage, apart from the TeamSync site's keys (DECISIONS 2026-11-23). The body writes only
 *   `names` (the last list; removed when empty), `teams` (the stepper value) and `shuffles` (a
 *   fingerprint of the last roster + its shuffle count, no names; DECISIONS 2026-11-22) under the prefix.
 *   The standalone shell keeps its own prefs under the same prefix (`theme`, `lang`,
 *   `last-seen-version`, `install-dismissed-at`, `report-queue`, `persist-offered`, `draft:*`);
 *   there are no keys outside it, no IndexedDB database and no OPFS folder.
 */
export const meta: MiniAppMeta = {
  contract: 1,
  id: "teams",
  name: { en: "Teams", bg: "Отбори", de: "Teams" },
  tagline: { en: "Fair random teams in seconds", bg: "Честни случайни отбори за секунди", de: "Faire Teams per Zufall in Sekunden" },
  icon: "miniapps/teams.svg",
  languages: LANGUAGES,
  status: "ready",
  storage: { prefix: "quizzard-teams:v1:" },
};

/**
 * The standalone TeamSync site; copied and shared teams end with it (the attribution line).
 * @remarks = `app.config.url` (scripts/miniapp-sync.test.ts); kept here because the package never
 * imports the repo's app.config.ts.
 */
export const STANDALONE_URL = "https://simeontsvetanov.github.io/teamsync-random-team-generator/";
