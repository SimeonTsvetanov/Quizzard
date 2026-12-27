// The sign-ins of door B (agents SPEC §4b "the app allows each sign-in"; the security review of 2026-12-23): who waits
// for the person's answer and who was let in, for one door (remote.ts). A typed code alone lets nobody in — the relay
// asks the app about every sign-in (`asking`), and that assistant can call no tool until the person says yes here.
// - The question (remote-ask.ts) opens when the relay asks, and again when it asks again after a reconnect. Closed
//   without an answer it is NOT a no: the sign-in keeps waiting — in the row, and behind "Answer" under the header — until
//   the person answers or its ten minutes are over (the relay ends it then without a word, so this end keeps the time).
// - After a lost link the relay asks again about every sign-in that still waits; one it does not name by a moment
//   after the welcome has ended there and leaves the row.
// - Who is let in is what the relay's `links` says, nothing else: never a host from the device's memory.
// - The person's answers travel as `allow`, `refuse`, `drop`; one that cannot be sent (the link is down) is said so.
import { type AllowedLink, LINKS_MAX, type LinkAsk, PENDING_LINK_MS } from "@simeonts/quizzard-quiz-agent-link";
import { withName } from "../i18n/agent.ts";
import { type Question, askAllow } from "./remote-ask.ts";
import { answerFrame } from "./remote-link.ts";
import { type AgentState, agentWords, noteLinked, tellChanged } from "./session.ts";

/**
 * After a welcome, how long the relay has to ask again about the sign-ins that waited before the link was lost, in ms:
 * one it does not name by then has ended there (its ten minutes were over) and leaves the row.
 */
export const ASK_SETTLE_MS = 3_000;
/** How long the relay has to confirm a "Let it in", in ms, before the app says that the request had ended. */
export const ALLOW_WAIT_MS = 5_000;

/** What the sign-ins need of their door. */
export interface SignInParts {
  readonly state: AgentState;
  /** The clock, in ms. */
  readonly now: () => number;
  /** The link is up: only then is a question opened. */
  readonly isOn: () => boolean;
  /** Sends a frame over the link; `false` when it is down. */
  readonly send: (frame: string) => boolean;
  /** Told where the first assistant the relay lists came from, `null` when it lists none: what the device remembers. */
  readonly keep: (host: string | null) => void;
}

/** The sign-ins of one door. */
export interface SignIns {
  /** The sign-ins that wait for the person's answer, the oldest first: none of them has a tool yet. */
  readonly pending: readonly LinkAsk[];
  /** The assistants the person let in, as the relay last listed them. */
  readonly assistants: readonly AllowedLink[];
  /** The relay welcomed a link: it will ask again about what still waits. */
  welcomed(): void;
  /** The relay asks about a sign-in (again). */
  asked(ask: LinkAsk): void;
  /** The relay lists who is let in. */
  listed(links: readonly AllowedLink[]): void;
  /** The relay took a yes: the assistant from `host` is in. */
  linked(host: string): void;
  /** The link is lost for now. */
  away(why: "lost" | "offline"): void;
  /** The person's yes or no to a waiting sign-in; `false` when it does not wait (any more) or could not be sent. */
  answer(t: "allow" | "refuse", link: string): boolean;
  /** The person ends one assistant they let in. */
  drop(link: string): void;
  /** Opens the question about the sign-in that waits longest, also one whose question was closed before. */
  ask(): void;
  /** The link is closed for good: nobody waits and nobody is let in over it. */
  clear(): void;
}

/** One door's sign-ins while its creator is mounted. */
interface Kept {
  readonly parts: SignInParts;
  /** Who waits, each with the timer that takes it off when its ten minutes are over. */
  pending: { readonly ask: LinkAsk; readonly timer: ReturnType<typeof setTimeout> }[];
  assistants: readonly AllowedLink[];
  /** The question on show. */
  question: Question | null;
  /** The sign-ins whose question the person closed without an answer: not asked about again until the relay asks again. */
  readonly later: Set<string>;
  /** After a welcome, the sign-ins the relay has asked about again so far; `null` once the others were taken off. */
  fresh: Set<string> | null;
  settle: ReturnType<typeof setTimeout> | undefined;
  /** The sign-ins the person let in and the relay has not confirmed yet, each with the wait for it. */
  readonly allowing: Map<string, ReturnType<typeof setTimeout>>;
}

function toast(kept: Kept, text: string): void {
  kept.parts.state.app.context.shell.toast(text);
}

/** "Answer" in the mark's line: the question again, also for a sign-in whose question was closed before. */
function ask(kept: Kept): void {
  kept.later.clear();
  showQuestion(kept);
}

/** Tells everything that shows the door, the mark's "Answer" included. */
function changed(kept: Kept): void {
  const { state } = kept.parts;
  state.asking = kept.pending.length > 0 ? (): void => { ask(kept); } : null;
  tellChanged(state);
}

/** Opens the question about the next sign-in that waits, unless one is open, the link is down or a game is on. */
function showQuestion(kept: Kept): void {
  const { state, isOn } = kept.parts;
  if (kept.question !== null || !isOn() || state.app.signal.aborted || state.keeper.isPlaying()) return;
  const next = kept.pending.find((one) => !kept.later.has(one.ask.link));
  if (next === undefined) return;
  const { link } = next.ask;
  kept.question = askAllow(state, next.ask, (given) => {
    kept.question = null;
    // Closed without an answer, or an answer that could not be sent: it waits in the row, and is not asked again by itself.
    if (given === "later" || !answer(kept, given, link)) kept.later.add(link);
    showQuestion(kept);
  });
}

/** Takes a sign-in off the waiting ones, with its question when that is on show. */
function unask(kept: Kept, link: string): void {
  const one = kept.pending.find((waiting) => waiting.ask.link === link);
  if (one === undefined) return;
  clearTimeout(one.timer);
  kept.pending = kept.pending.filter((waiting) => waiting !== one);
  kept.later.delete(link);
  if (kept.question?.link === link) {
    kept.question.close();
    kept.question = null;
  }
  showQuestion(kept);
}

/** Sends the person's answer about a sign-in; without an open link nothing is sent and the person is told. */
function say(kept: Kept, t: "allow" | "refuse" | "drop", link: string): boolean {
  if (kept.parts.send(answerFrame(t, link))) return true;
  toast(kept, agentWords(kept.parts.state.app).remoteNotNow);
  return false;
}

/** The person's yes or no to a waiting sign-in; `false` when it does not wait (any more) or could not be sent. */
function answer(kept: Kept, t: "allow" | "refuse", link: string): boolean {
  if (!kept.pending.some((one) => one.ask.link === link) || !say(kept, t, link)) return false;
  unask(kept, link);
  // The relay says nothing to a yes for a sign-in whose ten minutes were just over: then the person is told.
  if (t === "allow") {
    kept.allowing.set(link, setTimeout(() => {
      kept.allowing.delete(link);
      toast(kept, agentWords(kept.parts.state.app).remoteGone);
    }, ALLOW_WAIT_MS));
  }
  changed(kept);
  return true;
}

/** Keeps who the relay lists as let in, and tells the door what the device is to remember of it. */
function list(kept: Kept, links: readonly AllowedLink[]): void {
  kept.assistants = links;
  kept.parts.state.letIn = links.length;
  kept.parts.keep(links[0]?.host ?? null);
}

/** The relay welcomed a link: what it does not ask about again within a moment has ended there. */
function welcomed(kept: Kept): void {
  kept.parts.state.lost = null;
  clearTimeout(kept.settle);
  kept.fresh = new Set();
  kept.settle = setTimeout(() => {
    const again = kept.fresh ?? new Set<string>();
    kept.fresh = null;
    for (const one of [...kept.pending]) if (!again.has(one.ask.link)) unask(kept, one.ask.link);
    changed(kept);
  }, ASK_SETTLE_MS);
  changed(kept);
}

/** The relay asks about a sign-in, for the first time or again. */
function asked(kept: Kept, sign: LinkAsk): void {
  const { link } = sign;
  kept.fresh?.add(link);
  if (!kept.pending.some((one) => one.ask.link === link)) {
    // The relay keeps no more sign-ins than this for a device: one more is not its frame.
    if (kept.pending.length >= LINKS_MAX) return;
    kept.pending.push({ ask: sign, timer: setTimeout(() => {
      unask(kept, link);
      changed(kept);
    }, PENDING_LINK_MS) });
  }
  kept.later.delete(link);
  showQuestion(kept);
  changed(kept);
}

/** A yes that was on its way is asked about again after the next welcome, or its assistant is in the list then. */
function forgetAllowing(kept: Kept): void {
  for (const wait of kept.allowing.values()) clearTimeout(wait);
  kept.allowing.clear();
}

function clear(kept: Kept): void {
  for (const one of kept.pending) clearTimeout(one.timer);
  forgetAllowing(kept);
  clearTimeout(kept.settle);
  kept.pending = [];
  kept.assistants = [];
  kept.parts.state.letIn = 0;
  kept.parts.state.lost = null;
  kept.later.clear();
  kept.fresh = null;
  kept.question?.close();
  kept.question = null;
  kept.parts.state.asking = null;
}

/**
 * Makes the sign-ins of a door.
 * @param parts - the creator's state, the clock, and the door's link and memory
 */
export function createSignIns(parts: SignInParts): SignIns {
  const { state } = parts;
  const kept: Kept = { parts, pending: [], assistants: [], question: null, later: new Set(), fresh: null, settle: undefined, allowing: new Map() };
  return {
    get pending() { return kept.pending.map((one) => one.ask); },
    get assistants() { return kept.assistants; },
    welcomed: () => { welcomed(kept); },
    asked: (sign) => { asked(kept, sign); },
    listed(links) {
      list(kept, links);
      for (const { link } of links) {
        clearTimeout(kept.allowing.get(link));
        kept.allowing.delete(link);
        unask(kept, link);
      }
      changed(kept);
    },
    linked(host) {
      noteLinked(state, host, new Date(parts.now()).toISOString());
      toast(kept, withName(agentWords(state.app).remoteLinked, host));
      changed(kept);
    },
    away(why) {
      forgetAllowing(kept);
      state.lost = why;
    },
    answer: (t, link) => answer(kept, t, link),
    drop(link) {
      if (!kept.assistants.some((one) => one.link === link) || !say(kept, "drop", link)) return;
      // It leaves the list at once; the relay's own list follows.
      list(kept, kept.assistants.filter((one) => one.link !== link));
      changed(kept);
    },
    ask: () => { ask(kept); },
    clear: () => { clear(kept); },
  };
}
