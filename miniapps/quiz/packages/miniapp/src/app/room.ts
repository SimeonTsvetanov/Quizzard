// How much room the creator has: from 1100 px a quiz is made in the workspace (screens/workspace/), below it in the
// phone's steps quiz → round → question (docs/quiz-creator/WORKSPACE.md §3, §5). Also which screens those two arrange.
import type { Route } from "./routes.ts";

/** From this width a quiz's rounds, the open question and its slide stand side by side. */
export const DESK_QUERY = "(width >= 1100px)";

/** Whether the window has room for the workspace. */
export function isDesk(): boolean {
  return matchMedia(DESK_QUERY).matches;
}

/** The screens the workspace shows in one: the quiz, one of its rounds or one of its questions. */
export type DeskRoute = Extract<Route, { readonly screen: "quiz" | "round" | "editor" }>;

/**
 * Tells whether a screen is one the workspace shows.
 * @param route - any screen of the creator
 */
export function isDeskRoute(route: Route): route is DeskRoute {
  return route.screen === "quiz" || route.screen === "round" || route.screen === "editor";
}

/**
 * Tells whether a move stays inside one quiz's workspace: it then only selects something else, and takes the history
 * entry on show instead of a new one, so Back leaves for the library.
 * @param from - the screen of the entry on show
 * @param to - the screen asked for
 */
export function isDeskMove(from: Route, to: Route): boolean {
  return isDesk() && isDeskRoute(from) && isDeskRoute(to) && from.quiz === to.quiz;
}
