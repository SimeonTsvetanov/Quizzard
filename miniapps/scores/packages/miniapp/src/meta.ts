// The eager description of the Scores mini-app (contract `MiniAppMeta`, Quizmage PLAN §1.2): Quizmage's
// Home card, route and Settings → Data read it without loading the game screen. Also the few values of
// the repo's app.config.ts the package needs, because it never imports that file (Quizmage bundles the
// package alone); scripts/miniapp-sync.test.ts keeps them equal.
import { LANGUAGES, type MiniAppMeta, type StorageArea } from "./contract.ts";

/**
 * The browser storage the screen owns (contract `StorageArea`); the standalone page's context takes it
 * from here too.
 * @remarks Scores' own area inside Quizmage: the game under `state`. The GG Counter site's keys
 * (`gg-counter:v1:*` and its two pre-forge keys) are another app's and are never read or written
 * (Quizmage DECISIONS 2026-11-23). No IndexedDB database, no OPFS folder.
 */
export const STORAGE_AREA: StorageArea = { prefix: "quizzard-scores:v1:" };

/**
 * The Scores mini-app's meta.
 * @remarks
 * - `icon` is a path relative to the host page, not a bundled asset: Quizmage serves its own mark
 *   there (`miniapps/scores.svg`); the standalone site shows no mini-app icon.
 * - `storage` = {@link STORAGE_AREA}.
 */
export const meta: MiniAppMeta = {
  contract: 1,
  id: "scores",
  name: { en: "Scores", bg: "Точки", de: "Punkte" },
  tagline: { en: "Keep score on game night", bg: "Резултатът на игралната вечер", de: "Punkte zählen am Spieleabend" },
  icon: "miniapps/scores.svg",
  languages: LANGUAGES,
  status: "ready",
  storage: STORAGE_AREA,
};

/** The standalone site's id (`app.config.id`): the storage namespace `gg-counter:v1:` and the export file's `app`. */
export const STANDALONE_ID = "gg-counter";

/** The standalone site's name (`app.config.name`); shared leaderboards and the share title carry it. */
export const STANDALONE_NAME = "GG Counter";

/** The standalone site (`app.config.url`); every shared leaderboard ends with it (the attribution line). */
export const STANDALONE_URL = "https://simeontsvetanov.github.io/GG-counter/";
