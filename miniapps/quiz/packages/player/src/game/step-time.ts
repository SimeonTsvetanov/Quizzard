// The reducer's moves of the question's timer and its clip (game/step.ts maps them): start, pause, a command for the
// picture or clip, and the clip after some time. Pure, like the rest of the reducer.
import { type PlaybackCommand, playbackStep, playbackTick } from "@simeonts/quizzard-quiz-core/play";
import { runsItself } from "./move.ts";
import { CLIP_END_GRACE_MS, type GameState, type Timer } from "./state.ts";

/** The game with its timer changed. */
export function withTimer(state: GameState, change: Partial<Timer>): GameState {
  return { ...state, timer: { ...state.timer, ...change } };
}

/** Starts the question's timer: from the top once its time ran out. */
export function startTimer(state: GameState): GameState {
  const { status, totalMs } = state.timer;
  if (totalMs === 0 || status === "running") return state;
  // Started again after the time ran out: from the top.
  if (status === "done" || status === "cue") return withTimer(state, { status: "running", leftMs: totalMs, cueMs: 0 });
  return withTimer(state, { status: "running" });
}

/** Pauses the question's timer, or stops its cue. */
export function pauseTimer(state: GameState): GameState {
  if (state.timer.status === "running") return withTimer(state, { status: "paused" });
  // Stopping the cue keeps the game on this screen.
  if (state.timer.status === "cue") return withTimer(state, { status: "done", cueMs: 0 });
  return state;
}


/**
 * A command for the screen's picture or clip. The question's timer starts with the clip (Moni 2026-11-26:
 * the time is the clip's time too — a longer clip stops with it, a shorter one leaves the rest of the time),
 * where the game runs by itself; a timer still waiting when the clip ends starts then.
 */
export function media(state: GameState, command: PlaybackCommand): GameState {
  const screen = state.screens[state.index];
  const kind = screen?.media;
  const isZoom = command === "zoom" || command === "unzoom";
  // A picture only zooms; a clip plays, and zooms when it has a picture of its own (a video).
  if (kind === undefined || (isZoom ? screen?.zoom !== true : kind !== "clip")) return state;
  const moved = playbackStep(state.media, command);
  if (moved === state.media) return state;
  const hasStarted = moved.status === "playing" && state.media.status === "idle";
  const hasEnded = moved.status === "ended" && state.media.status !== "ended";
  const isWaiting = state.timer.status === "idle" && state.timer.totalMs > 0;
  const timer = (hasStarted || hasEnded) && runsItself(state) && isWaiting ? { ...state.timer, status: "running" as const } : state.timer;
  return { ...state, media: moved, timer };
}

/**
 * The clip after some time. One whose window never said "ended" is taken as ended a moment after its
 * length; and a clip longer than the question's time ends when that time has played (Moni 2026-11-25:
 * a clip nobody cut starts at its start and stops at the question's limit — 30 s set, 30 s played).
 */
export function tickMedia(state: GameState, elapsed: number): GameState {
  const screen = state.screens[state.index];
  const clipMs = screen?.clipMs ?? 0;
  const limitMs = (screen?.seconds ?? 0) * 1000;
  const moved = playbackTick(state.media, elapsed);
  if (moved === state.media) return state;
  const ticked = { ...state, media: moved };
  const isOver = (clipMs > 0 && moved.ms >= clipMs + CLIP_END_GRACE_MS) || (limitMs > 0 && moved.ms >= limitMs);
  return isOver ? media(ticked, "ended") : ticked;
}
