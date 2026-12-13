// The forge a11y-check's `--screens` for Quizmage (PLAN T-13): every vendored mini-app's own scenarios
// with `"scope": "miniapp"` (its tests/a11y/screens.json, unedited), each opened from Home by its card,
// then Quizmage's own scenarios of the quiz player's heroes (HEROES-PLAN H-11) and its shootout (TIEBREAK-PLAN TB-09).
// The check loads `<url>` again before each scenario with `page.goto(url)`; on a hash URL (`#/scores`)
// that is a same-document navigation that keeps the page — the open dialog, the players — so the run
// starts at Home (`http://localhost:4173/`), which reloads for real every time.
//   node .../a11y-check.mjs http://localhost:4173/ --screens "$(node scripts/a11y-screens.ts)"
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** One a11y-check action (`click` / `fill` + `text` / `focus` / `press` / `wait`). */
export type ScreenAction = Readonly<Record<string, string | number>>;

/** One a11y-check scenario; `scope` marks a mini-app's own screens (GG Counter's file has it). */
export interface Screen {
  readonly name: string;
  readonly scope?: string;
  readonly actions: readonly ScreenAction[];
}

/** Vendored repos with an a11y screens file, by the route id of their mini-app. */
export const VENDORED_SCREENS: Readonly<Record<string, string>> = { scores: "miniapps/scores/tests/a11y/screens.json" };

/** How long the scenario waits for the mini-app's chunk after the card is clicked (ms). */
const OPEN_WAIT_MS = 600;
/**
 * How long a heroes scene runs before its end state is checked (ms): the longest planned chain of the board
 * is 7.9 s (HEROES-PLAN §1.6), the award ceremony about 5 s; the check itself waits only for finite
 * animations, and the heroes' idle loops never end.
 */
const SCENE_WAIT_MS = 8000;
/** How long the tiebreak's standoff runs (ms): fists shaken in turn, then a sulk, about 2 s. */
const TIE_WAIT_MS = 3000;

/**
 * Turns a mini-app's scenarios into Quizmage ones: only `"scope": "miniapp"`, each first opens the
 * mini-app from Home; names get the id as a prefix.
 * @param id - the mini-app's route id (its Home card is `[data-card="<id>"]`)
 * @param screens - the mini-app's screens.json
 */
export function quizzardScreens(id: string, screens: readonly Screen[]): Screen[] {
  const open: ScreenAction[] = [{ click: `[data-card="${id}"]` }, { wait: OPEN_WAIT_MS }];
  return screens.filter((screen) => screen.scope === "miniapp").map((screen) => ({ name: `${id}:${screen.name}`, scope: "miniapp", actions: [...open, ...screen.actions] }));
}

/**
 * Makes a one-question quiz in the creator (the check keeps IndexedDB between scenarios, so each makes its
 * own) and opens it again from the library. The round's screen is a pane of the quiz on a wide screen and a
 * screen of its own on a phone, so the way back to the quiz goes through Home and the library, the same at
 * every width.
 */
const MAKE_QUIZ: readonly ScreenAction[] = [
  { click: '[data-card="quiz"]' }, { wait: OPEN_WAIT_MS },
  // "New quiz" opens its window; Create, then "Standard": every scenario has fresh storage, so the guided start opens
  // question 1 in the editor's simple form (DECISIONS 2026-12-13).
  { click: "[data-new-quiz]" }, { wait: OPEN_WAIT_MS }, { click: "[data-new-quiz-create]" }, { wait: OPEN_WAIT_MS },
  { click: "[data-pick-standard]" }, { wait: OPEN_WAIT_MS },
  { fill: "[data-prompt]", text: "Which river flows through Paris?" }, { fill: "[data-open-answer]", text: "The Seine" }, { click: "[data-done]" },
  { click: "[data-home-link]" }, { click: '[data-card="quiz"]' }, { wait: OPEN_WAIT_MS }, { click: ".quiz-card-open" },
];
/**
 * The quiz of {@link MAKE_QUIZ} played on to the teams screen: four teams, "Team 1" … (a new game has the heroes off,
 * H-15). Moves by keyboard on the stage: a pointer click there hands the focus back to the page on purpose (Space is
 * "next" again).
 */
const TO_TEAMS: readonly ScreenAction[] = [...MAKE_QUIZ, { click: "[data-play-quiz]" }, { wait: OPEN_WAIT_MS }, { press: "Space" }];

/** How long the heroes take to come once switched on (ms): their lazy chunk, then the teams drawn again. */
const HEROES_WAIT_MS = 900;

/**
 * {@link TO_TEAMS} with the heroes switched on over the teams (H-15): every team gets its hero. The check empties
 * localStorage before each scenario, so the device's last choice never starts a game with them on and the click
 * always switches on; the click lets the focus go (views/teams.ts), so the keys work on the stage again.
 */
const TO_HERO_TEAMS: readonly ScreenAction[] = [...TO_TEAMS, { click: "input[data-heroes-switch]" }, { wait: HEROES_WAIT_MS }];

/**
 * Gives the first two teams (t1, t2) points in the scores dialog (S); the others keep 0.
 * @param first - the first team's points
 * @param second - the second team's points
 */
const points = (first: number, second: number): ScreenAction[] => [
  { press: "s" }, { fill: '[data-cell^="t1:"]', text: String(first) }, { fill: '[data-cell^="t2:"]', text: String(second) }, { press: "Escape" },
];

/**
 * Jumps by the menu's "Go to" to a screen: the live stage arrives there and plays its scene.
 * @param tile - the selector of the screen's tile
 */
const jump = (tile: string): ScreenAction[] => [{ press: "m" }, { focus: tile }, { press: "Enter" }];

/**
 * The quiz player's teams screen as a new game shows it (the heroes off, H-15), then its heroes switched on (HEROES-PLAN
 * H-11): the teams screen, the hero picker, the board, the tiebreak and the award ceremony.
 */
export const QUIZ_HEROES_SCREENS: readonly Screen[] = [
  { name: "quiz:teams", scope: "miniapp", actions: TO_TEAMS },
  { name: "quiz:heroes-teams", scope: "miniapp", actions: TO_HERO_TEAMS },
  { name: "quiz:heroes-picker", scope: "miniapp", actions: [...TO_HERO_TEAMS, { focus: ".qh-pick" }, { press: "Enter" }] },
  { name: "quiz:heroes-board", scope: "miniapp", actions: [...TO_HERO_TEAMS, ...points(2, 1), ...jump('[data-jump-screen="board"]'), { wait: SCENE_WAIT_MS }] },
  { name: "quiz:heroes-tie", scope: "miniapp", actions: [...TO_HERO_TEAMS, ...points(1, 1), ...jump('[data-jump-screen="tie"]'), { wait: TIE_WAIT_MS }] },
  { name: "quiz:heroes-final", scope: "miniapp", actions: [...TO_HERO_TEAMS, ...points(2, 1), ...jump('[data-jump="end"]'), { wait: SCENE_WAIT_MS }] },
];

/** How long the tiebreak's opening runs (ms): the heroes' march to the line ends at about 3.6 s (TIEBREAK-PLAN §6). */
const SHOOT_WAIT_MS = 4500;

/**
 * The quiz of {@link TO_TEAMS} with tiebreak questions added on its quiz screen (TIEBREAK-PLAN TB-09): the first of the
 * three gets a year, the two left empty are left out of the game ("Play anyway"); played on to the teams screen, where
 * the heroes are switched on as in {@link TO_HERO_TEAMS}.
 */
const TO_TIEBREAK_TEAMS: readonly ScreenAction[] = [
  ...MAKE_QUIZ,
  { click: "[data-add-tiebreak]" }, { click: '[data-focus^="question:"]' },
  { fill: "[data-prompt]", text: "In what year did the Berlin Wall fall?" }, { fill: "[data-number-answer]", text: "1989" }, { click: "[data-done]" },
  { click: "[data-home-link]" }, { click: '[data-card="quiz"]' }, { wait: OPEN_WAIT_MS }, { click: ".quiz-card-open" },
  { click: "[data-play-quiz]" }, { click: "[data-unfinished-go]" }, { wait: OPEN_WAIT_MS }, { press: "Space" },
  { click: "input[data-heroes-switch]" }, { wait: HEROES_WAIT_MS },
];

/** The first two teams level after the one round, then on from its leaderboard to the shootout's opening. */
const TO_SHOOTOUT: readonly ScreenAction[] = [...TO_TIEBREAK_TEAMS, ...points(1, 1), ...jump('[data-jump-screen="board"]'), { press: "Space" }];

/**
 * The shootout (TIEBREAK-PLAN TB-09): the opening once the heroes stand on the line, the host's answer screen with a
 * number typed, and the tie screen after the one question ran out unanswered.
 */
export const QUIZ_TIEBREAK_SCREENS: readonly Screen[] = [
  { name: "quiz:tiebreak-opening", scope: "miniapp", actions: [...TO_SHOOTOUT, { wait: SHOOT_WAIT_MS }] },
  { name: "quiz:tiebreak-answer", scope: "miniapp", actions: [...TO_SHOOTOUT, { press: "Space" }, { press: "Space" }, { fill: '[data-shoot-field="t1"]', text: "1990" }] },
  { name: "quiz:tiebreak-tie", scope: "miniapp", actions: [...TO_SHOOTOUT, { press: "Space" }, { press: "Space" }, { press: "Space" }, { press: "Space" }, { wait: TIE_WAIT_MS }] },
];

function main(): void {
  const root = resolve(import.meta.dirname, "..");
  const screens = Object.entries(VENDORED_SCREENS).flatMap(([id, file]) => {
    const path = join(root, file);
    if (!existsSync(path)) throw new Error(`${file} is missing — run git submodule update --init`);
    return quizzardScreens(id, JSON.parse(readFileSync(path, "utf8")) as Screen[]);
  });
  console.log(JSON.stringify([...screens, ...QUIZ_HEROES_SCREENS, ...QUIZ_TIEBREAK_SCREENS]));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
