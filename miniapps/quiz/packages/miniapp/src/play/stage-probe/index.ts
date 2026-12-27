// The stage probe (e2e build only: app/test/probe/stage.html; never in app/dist): the player's real stage with the real
// views of "Play online" — a question the phones answer, the row of who has answered at its foot, "Time is up" — on a
// fixture quiz, with no room. The spec (tests/e2e/online-stage-fit.spec.ts) asks for one case after the other with a
// `stage-case` event, so a whole table of slides, sizes and team counts is measured on one page.
import "../../styles/tokens.css";
import "../../styles/slide.css";
import "../../styles/play.css";
import "../../styles/online-host.css";
import { type Online, audienceExtension, hostWords } from "@simeonts/quizzard-quiz-online/host";
import { type GameState, type PlayEnv, h } from "@simeonts/quizzard-quiz-player/kit";
import { MASCOTS, type Stage, type Team, createCast, createEnv, createGame, createStage } from "@simeonts/quizzard-quiz-player/lab";
import { heroes } from "../heroes.ts";
import { playerRoot, probeBar } from "../marking-probe/frame.ts";
import { type MediaId, type ProbeLang, stageFile, teamName } from "./fixtures.ts";

/** One case of the stage, as the spec asks for it. */
export interface StageCase {
  /** A question's id, or a Golden pyramid round's (fixtures.ts). */
  readonly slide: string;
  readonly teams: number;
  readonly lang?: ProbeLang;
  /** How many teams have answered; left out = none. */
  readonly answered?: number;
  /** The clock: left out = running; `done` = "Time is up", `cue` = and the game moves on by itself. */
  readonly timer?: "running" | "done" | "cue";
  /** The bar's line "Teams can still change their answers…" shows. */
  readonly note?: boolean;
  /** `audience` = the room's window, the stage alone; left out = the host's, over its bar. */
  readonly view?: "stage" | "audience";
  /** A game without phones: the same screen, no row. */
  readonly offline?: boolean;
}

/** Where the files of the media slides are. */
export type MediaUrls = Readonly<Record<MediaId, string>>;

/** The teams of a case, each with a hero and a colour of its own. */
function teamsOf(count: number): Team[] {
  return Array.from({ length: count }, (_, index) => ({ id: `t${String(index + 1)}`, name: teamName(index), hero: MASCOTS[index % MASCOTS.length]?.id ?? "wizard", colour: index }));
}

/** The online part of a game whose phones answer a question now. */
function openPart(q: string, teams: readonly Team[], answered: number, lang: ProbeLang): Online {
  const seats = Object.fromEntries(teams.map((team, index) => [team.id, index + 1]));
  return { v: 1, pin: "482913", joinUrl: "https://quizmage.com/join", lang, link: "on", phase: "open", lobby: [], seats, sheets: {}, open: { q, answered: teams.slice(0, answered).map((team) => team.id) } };
}

/** The game of a case: on its question's screen, its clock as asked. */
function gameOf(env: PlayEnv, asked: StageCase): GameState {
  const game = createGame(env.file, { teamName: (n) => teamName(n - 1) });
  const index = game.screens.findIndex((screen) => (screen.questionId === asked.slide && screen.screen === "question") || (screen.roundId === asked.slide && screen.screen === "pyramid"));
  if (index < 0) throw new Error(`stage probe: no slide "${asked.slide}"`);
  const teams = teamsOf(asked.teams);
  const totalMs = (game.screens[index]?.seconds ?? 60) * 1000;
  const status = asked.timer ?? "running";
  const timer = { status, totalMs, leftMs: status === "running" ? totalMs * 0.87 : 0, cueMs: status === "cue" ? 1200 : 0 };
  const state: GameState = { ...game, index, teams, nextTeam: asked.teams + 1, timer };
  return asked.offline === true ? state : { ...state, online: openPart(asked.slide, teams, asked.answered ?? 0, asked.lang ?? "bg") };
}

/** The player's fixed parts in a language, with the views of "Play online" in them, as the app's windows have them. */
function onlineEnv(lang: ProbeLang, urls: MediaUrls): PlayEnv {
  const file = stageFile(lang);
  const env = createEnv({ file, dispatch: () => undefined, cast: createCast(heroes), mediaUrl: (id) => urls[id as MediaId] });
  const extension = audienceExtension({});
  return { ...env, views: extension.views?.(env.views) ?? env.views, extension };
}

/** The window on the page: a stage in the host's frame or the audience's. */
interface Frame {
  readonly key: string;
  readonly env: PlayEnv;
  readonly stage: Stage;
  readonly note: HTMLElement;
}

/**
 * Mounts the probe into the page's main element (`data-miniapp="quiz"`, where the quiz's scoped styles reach): it draws
 * nothing until the first `stage-case` event, and keeps its window between cases of one language and one view.
 * @param root - the element
 * @param urls - where the media files are
 */
export function mountStageProbe(root: HTMLElement, urls: MediaUrls): void {
  const theme = new URLSearchParams(location.search).get("theme");
  if (theme === "light" || theme === "dark") document.documentElement.setAttribute("data-theme", theme);
  let frame: Frame | null = null;
  const open = (lang: ProbeLang, view: "stage" | "audience"): Frame => {
    const key = `${lang}:${view}`;
    if (frame?.key === key) return frame;
    frame?.stage.destroy();
    const env = onlineEnv(lang, urls);
    const stage = createStage(env, { canEdit: view === "stage", isLive: true });
    const bar = probeBar(env, () => undefined);
    bar.setFace({ icon: "right", text: env.t("control.next") });
    const note = h("p", { class: "qp-bar-note", role: "status" });
    bar.element.prepend(note);
    root.replaceChildren(playerRoot(env, view, [h("div", { class: "qp-stage-box" }, stage.element), ...(view === "stage" ? [bar.element] : [])]));
    frame = { key, env, stage, note };
    return frame;
  };
  root.addEventListener("stage-case", (event) => {
    // Because only the spec sends this event, with a case of the type above.
    const asked = (event as CustomEvent<StageCase>).detail;
    const { env, stage, note } = open(asked.lang ?? "bg", asked.view ?? "stage");
    note.textContent = asked.note === true ? hostWords(env.lang).stillOpen : "";
    stage.show(gameOf(env, asked));
  });
  root.setAttribute("data-probe-ready", "stage");
}
