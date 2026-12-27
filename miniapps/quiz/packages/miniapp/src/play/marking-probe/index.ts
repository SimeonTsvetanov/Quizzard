// The marking probe (online PLAN ON-07a): the host's marking view of "Play online" on fixture games, with no room — in
// the e2e build only (app/test/probe/marking.html, built by app/test/vite.probe.config.ts; never in app/dist). The
// address picks what is drawn: `?case=` (fixtures.ts), `?view=stage|panel|audience` (one screen H5a–H5c, the host's
// panel H4a, the big screen meanwhile H4b), `?lang=en|bg|de`, `?theme=light|dark`. The view's intents change the
// fixture's marks, so the marking can be played: ✓ / ✗, a proposal confirmed or flipped, Undo, the points at the end.
import "../../styles/tokens.css";
import "../../styles/slide.css";
import "../../styles/play.css";
import "../../styles/online-host.css";
import type { HeroId } from "@simeonts/quizzard-quiz-player";
import { type HostMark, type MarkingModel, type MarkingParts, type MarkingTeam, checkingStage, hostWords, markingCard, markingFace, markingStage, pinGroups, roomCard } from "@simeonts/quizzard-quiz-online/host";
import { type PlayEnv, h } from "@simeonts/quizzard-quiz-player/kit";
import { Copy, KeyRound, Lock, Smartphone, Undo2, Wifi, createElement } from "lucide";
import { heroes } from "../heroes.ts";
import { CASE_IDS, type CaseId, type ProbeLang, probeCase } from "./fixtures.ts";
import { type ProbeBar, nowCard, panelOf, playerRoot, probeBar, probeEnv, stageWith } from "./frame.ts";
import { type ProbeGame, probeGame } from "./probe-state.ts";

/** The marks the views ask the page for (lucide, as the online host's chunk draws them). */
const MARKS = { phone: Smartphone, lock: Lock, undo: Undo2, online: Wifi, pin: KeyRound, copy: Copy } as const;
const mark = (name: HostMark): SVGElement => createElement(MARKS[name], { width: 24, height: 24, "stroke-width": 1.75, "aria-hidden": "true" });

/** A team's hero, still: a figure, or `null` for a hero this version has not. */
function figureOf(team: MarkingTeam): HTMLElement | null {
  try {
    // Because figure() refuses an id it does not know: that throw is caught here.
    return heroes.figure({ hero: team.hero as HeroId, colour: team.colour, mode: "still" }).element;
  } catch {
    return null;
  }
}

/** A team's head, as the player's rows draw heroes beside names. */
function headOf(team: MarkingTeam): HTMLElement | null {
  const figure = figureOf(team);
  return figure === null ? null : h("span", { class: "qp-head" }, figure);
}

/** What the address asks for. */
interface Asked {
  readonly lang: ProbeLang;
  readonly id: CaseId;
  readonly view: "stage" | "panel" | "audience";
}

function askedOf(search: string): Asked {
  const params = new URLSearchParams(search);
  const lang = params.get("lang");
  const id = CASE_IDS.find((one) => one === params.get("case")) ?? "bush";
  const view = params.get("view");
  return { lang: lang === "bg" || lang === "de" ? lang : "en", id, view: view === "panel" || view === "audience" ? view : "stage" };
}

/** Draws the marking for the host (one screen or the panel), played on the fixture's game. */
function hostView(env: PlayEnv, game: ProbeGame, asked: Asked): { element: HTMLElement; bar: ProbeBar } {
  const words = hostWords(asked.lang);
  let model: MarkingModel = game.model();
  const views: { update(next: MarkingModel): void }[] = [];
  const redraw = (): void => {
    model = game.model();
    for (const view of views) view.update(model);
    bar.setFace(markingFace(model, words));
  };
  const parts: MarkingParts = { words, head: headOf, mark, onMark: (group, right) => { game.mark(group, right); redraw(); }, onUndo: () => { game.undo(); redraw(); } };
  const bar = probeBar(env, () => { document.body.dataset["probeNext"] = String(Number(document.body.dataset["probeNext"] ?? "0") + 1); });
  bar.setFace(markingFace(model, words));
  if (asked.view === "stage") {
    const view = markingStage(model, parts);
    views.push(view);
    return { element: playerRoot(env, "stage", [h("div", { class: "qp-stage-box" }, stageWith(env, { element: view.element }, true).element), bar.element]), bar };
  }
  const card = markingCard(model, parts);
  views.push(card);
  const preview = stageWith(env, { element: checkingStage(model, { words, figure: figureOf }) }, false);
  const room = roomCard({ online: model.teams.length, pin: pinGroups("482913"), until: "23:40" }, words, mark);
  const where = `${model.kicker} · ${words.marking}`;
  return { element: playerRoot(env, "panel", [panelOf(env, where, { main: card.element, side: [nowCard(env, preview), room] }, bar.element)]), bar };
}

/**
 * Mounts the probe into the page's main element (`data-miniapp="quiz"`, where the quiz's scoped styles reach).
 * @param root - the element
 */
export function mountMarkingProbe(root: HTMLElement): void {
  const asked = askedOf(location.search);
  const theme = new URLSearchParams(location.search).get("theme");
  if (theme === "light" || theme === "dark") document.documentElement.setAttribute("data-theme", theme);
  document.documentElement.lang = asked.lang;
  const env = probeEnv(asked.lang);
  const game = probeGame(probeCase(asked.id, asked.lang));
  if (asked.view === "audience") {
    const view = checkingStage(game.model(), { words: hostWords(asked.lang), figure: figureOf });
    root.replaceChildren(playerRoot(env, "audience", [h("div", { class: "qp-stage-box" }, stageWith(env, { element: view }, true).element)]));
  } else root.replaceChildren(hostView(env, game, asked).element);
  // The stage measures its box: the page is ready once it has been laid out.
  requestAnimationFrame(() => { requestAnimationFrame(() => { root.setAttribute("data-probe-ready", asked.id); }); });
}
