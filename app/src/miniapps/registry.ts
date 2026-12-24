// The shell's mini-app registry (PLAN §1.4): the only file a new mini-app changes. Home order;
// validated by registry.test.ts and at start in development and the e2e build (main.ts).
import { validateRegistry, type MiniAppEntry, type RegistryError, type StorageArea } from "@simeonts/quizzard-core";
import { ATTRIBUTION_NAME_PARAM, ATTRIBUTION_URL_PARAM, TEAMS_PARAM } from "@simeonts/teamsync-random-team-generator-miniapp/host-api";
import { meta as teamsMeta } from "@simeonts/teamsync-random-team-generator-miniapp/meta";
import { meta as scoresMeta } from "gg-counter-miniapp/meta";
import { meta as sheetMeta } from "@simeonts/quizzard-sheet-miniapp/meta";
import { TIPS_PREF_KEY as QUIZ_TIPS_KEY } from "@simeonts/quizzard-quiz-miniapp/host-api";
import { meta as quizMeta } from "@simeonts/quizzard-quiz-miniapp/meta";
import { app } from "../config.ts";
import { getLanguage } from "../i18n/index.ts";
import { e2eEntries } from "./e2e-entries.ts";

/** The shell's own storage area (`quizzard:v1:`); no mini-app area may overlap it. */
export const SHELL_STORAGE_AREA: StorageArea = { prefix: `${app.id}:v1:` };

/**
 * Mini-apps shipped to users, in registry order. A vendored mini-app's line takes its package's own
 * `meta` (id, names, tagline, icon path, languages, storage area — one source, PLAN §1.1 item 2) and
 * loads its body and Help lazily; its storage area is its own (`quizzard-teams:v1:`,
 * `quizzard-scores:v1:`), apart from the standalone sites' keys (DECISIONS 2026-11-23). The quiz
 * creator's area also names its IndexedDB database (`quizzard-quiz`), which Settings measures and clears.
 */
const SHIPPED: readonly MiniAppEntry[] = [
  {
    meta: teamsMeta,
    load: () => import("@simeonts/teamsync-random-team-generator-miniapp"),
    help: () => import("@simeonts/teamsync-random-team-generator-miniapp/help"),
  },
  {
    meta: scoresMeta,
    load: () => import("gg-counter-miniapp"),
    help: () => import("gg-counter-miniapp/help"),
  },
  {
    meta: sheetMeta,
    load: () => import("@simeonts/quizzard-sheet-miniapp"),
    // Only the Help of the language on show (with English, the contract's fallback) is loaded (languages PLAN G-07).
    help: () => import("@simeonts/quizzard-sheet-miniapp/help").then(({ loadHelp }) => loadHelp(getLanguage())),
  },
  {
    meta: quizMeta,
    load: () => import("@simeonts/quizzard-quiz-miniapp"),
    help: () => import("@simeonts/quizzard-quiz-miniapp/help"),
    // Before its data is cleared, a device that connected an assistant tells the relay to forget it (DECISIONS 2026-12-24).
    beforeClear: () => import("@simeonts/quizzard-quiz-miniapp/before-clear"),
  },
];

/**
 * The tool that leads Home as the large hero tile, whatever was used last (Moni 2026-12-05: Quizzes, the quiz
 * creator, is the main thing, the other tools are secondary; DECISIONS 2026-12-05). Its line on the tile is
 * `app.home.heroPitch`.
 */
export const HOME_HERO_ID: string = quizMeta.id;

/**
 * Tools whose Help section offers "Show the tips again": tool id → the key, inside the tool's own storage area,
 * of the tips it has shown (the quiz creator's storage/tips.ts); removing it shows each tip once more.
 */
export const TIPS_KEYS: ReadonlyMap<string, string> = new Map([[quizMeta.id, QUIZ_TIPS_KEY]]);

/** The quiz creator's launch parameter (its app/routes.ts `AUDIENCE_PARAM`; the shell reads only a package's light modules). */
const QUIZ_AUDIENCE_PARAM = "audience";
/** The quiz creator's parameter after another app shared a text with the installed Quizmage (scripts/share-target.ts). */
const QUIZ_SHARED_PARAM = "shared";
/** The quiz creator's parameter of a topic idea on Home: "Make a quiz with AI" opens with it (its app/routes.ts `TOPIC_PARAM`). */
export const QUIZ_TOPIC_PARAM = "topic";

/**
 * The launch parameters Quizmage passes on to a mini-app (`context.query`), from each package's
 * host API; the rest of a route's query stays out. TeamSync's `shared` (Android share target) and
 * embed mode belong to its standalone site (PLAN §2: none in Quizmage v1), so `#/teams?shared=…`
 * never fills its list. GG Counter's screen reads no launch parameter (its host-api lists none), so
 * `scores` gets an empty query; so does the Answer sheet. The quiz creator's screens live in
 * `history.state`, never in the address; its parameters are `audience`, with which a playing quiz
 * opens its audience window (`#/quiz?audience=1`: the stage alone, fed by the window that opened it),
 * and `shared`, with which the service worker opens it after the system's share (`#/quiz?shared=1`;
 * the text itself waits in a cache entry, never in the address — DECISIONS 2026-11-28).
 * A mini-app without a line here gets the whole query.
 */
const LAUNCH_PARAMS: Readonly<Partial<Record<string, readonly string[]>>> = { teams: [TEAMS_PARAM], scores: [], sheet: [], quiz: [QUIZ_AUDIENCE_PARAM, QUIZ_SHARED_PARAM, QUIZ_TOPIC_PARAM] };

/**
 * Parameters Quizmage adds on its own (never read from the address): Teams names the app in the last
 * line of copied and shared teams, so inside Quizmage that line says Quizmage and links here
 * (TeamSync host API; DECISIONS 2026-11-22).
 */
const HOST_PARAMS: Readonly<Partial<Record<string, readonly (readonly [string, string])[]>>> = {
  teams: [[ATTRIBUTION_NAME_PARAM, app.name], [ATTRIBUTION_URL_PARAM, app.url]],
  // GG Counter's shared leaderboard reads the same two keys (its packages/miniapp/src/share/attribution.ts).
  scores: [[ATTRIBUTION_NAME_PARAM, app.name], [ATTRIBUTION_URL_PARAM, app.url]],
};

/** Every registered mini-app; the e2e build adds the routing probe (see e2e-entries.ts). */
export const miniApps: readonly MiniAppEntry[] = [...SHIPPED, ...e2eEntries];

/**
 * Lists every problem of a registry (`validateRegistry` against the shell's storage area).
 * @param entries - the registry to check; the app's own by default
 * @returns no items when the registry is valid
 */
export function registryErrors(entries: readonly MiniAppEntry[] = miniApps): readonly RegistryError[] {
  const result = validateRegistry(entries, SHELL_STORAGE_AREA);
  return result.ok ? [] : result.errors;
}

/** Ids of the mini-apps that can be opened (a "coming" card has nothing to load). */
export function openableIds(entries: readonly MiniAppEntry[] = miniApps): readonly string[] {
  return entries.filter((entry) => entry.meta.status === "ready").map((entry) => entry.meta.id);
}

/**
 * Returns a mini-app's name in the UI language, English when it has no translation.
 * @param entry - the registry line
 */
export function miniAppName(entry: MiniAppEntry): string {
  return entry.meta.name[getLanguage()] ?? entry.meta.name.en;
}

/**
 * Returns a mini-app's one-line tagline in the UI language, English when it has no translation.
 * @param entry - the registry line
 */
export function miniAppTagline(entry: MiniAppEntry): string {
  return entry.meta.tagline[getLanguage()] ?? entry.meta.tagline.en;
}

/**
 * Returns the launch parameters of a route that the mini-app takes from Quizmage.
 * @param entry - the registry line
 * @param query - the query of the route (`#/<id>?…`)
 * @returns a new object; only the parameters listed for the mini-app, all of them when none are listed
 */
export function launchQuery(entry: MiniAppEntry, query: URLSearchParams): URLSearchParams {
  const allowed = LAUNCH_PARAMS[entry.meta.id];
  const fromRoute = allowed === undefined ? new URLSearchParams(query) : new URLSearchParams([...query].filter(([name]) => allowed.includes(name)));
  // Set by Quizmage itself, after the filter: a link can never supply or change them.
  for (const [name, value] of HOST_PARAMS[entry.meta.id] ?? []) fromRoute.set(name, value);
  return fromRoute;
}

/** One row of Settings → Your data: a mini-app that can be opened, or Quizmage's own settings. */
export interface DataArea {
  /** The mini-app id, or the app id for the shell's own area. */
  readonly id: string;
  /** The mini-app behind the row; absent for the shell's own area. */
  readonly entry?: MiniAppEntry;
  readonly area: StorageArea;
}

/**
 * Lists the storage areas people can see, export and clear in Settings: every mini-app that can be
 * opened, then the shell's own.
 * @param entries - the registry; the app's own by default
 */
export function dataAreas(entries: readonly MiniAppEntry[] = SHIPPED): readonly DataArea[] {
  const tools = entries.filter((entry) => entry.meta.status === "ready").map((entry) => ({ id: entry.meta.id, entry, area: entry.meta.storage }));
  return [...tools, { id: app.id, area: SHELL_STORAGE_AREA }];
}
