// Everything one mounted creator needs: the host's services, the storage, the registries, the screen
// on show and the quiz that is open. Screens read it and call its moves; they never touch storage.
import type { Answer, Env, MediaEntry, Quiz } from "@simeonts/quizzard-quiz-core";
import type { Lang, MiniAppContext } from "../contract.ts";
import type { Translate } from "../i18n/translate.ts";
import type { MediaUrls } from "../media/urls.ts";
import type { DeckScreens } from "../screens/deck.ts";
import type { GuidedQuestion } from "../screens/editor-guide.ts";
import type { Saver } from "../storage/saver.ts";
import type { QuizStore, QuizSummary, StoredQuiz } from "../storage/store.ts";
import type { UiRegistries } from "../ui-registry.ts";
import type { Exported } from "./entry-keep.ts";
import type { Navigator, Route } from "./routes.ts";

/** The workspace on show (screens/workspace/): it brings its panes up to date itself instead of being drawn anew. */
export interface WorkspaceView {
  /** How many of the tool's history entries lay below the one it was last drawn in. */
  readonly depth: number;
  /**
   * Brings the panes up to date with the route and the quiz, with the row that `focus` names open.
   * @returns `false` when it cannot show them (another screen, quiz or language, a narrower window): the screen is drawn anew
   */
  redraw(focus?: string): boolean;
  /** Where a move's focus goes: the first match in the panes, then in the host's header. */
  readonly find: (focus: string) => HTMLElement | null;
}

/** What survives a redraw of the screen but is not part of the quiz. */
export interface ViewState {
  /** The round the wide layout shows next to the rounds list while the route names none. */
  lastRound: string | null;
  /** The round's settings strip is open. */
  isSettingsOpen: boolean;
  /** The questions of a round are shown readable; `false` = blurred, so a screen shared with the players gives nothing away (the start). */
  showsQuestions: boolean;
  /** What is typed in the library's search field. */
  query: string;
  /** The quiz whose name is being edited in the library. */
  renaming: string | null;
  /** Phone: the editor's live preview is shown. */
  isLiveOpen: boolean;
  /** The preview shows the answers. */
  isRevealed: boolean;
  /** Answers typed under another answer type in this editor visit, so switching back loses nothing. */
  readonly drafts: Map<string, Answer>;
  /** The screen was just opened (cards deal in); a redraw of the same screen is not. */
  isEntering: boolean;
  /** Stops what the screen on show started (the player of the Play screen); run before the next screen is drawn. */
  cleanup: (() => void) | null;
  /** Takes a Back or Forward that would leave the screen on show (a game asks first, screens/play.ts): `true` = it stays. A
   *  link or a typed address is not held. */
  holdTraverse: (() => boolean) | null;
  /** The last export of this visit: shown under the quiz's actions; kept in the history entry too (entry-keep.ts). */
  exported: Exported | null;
  /** The quizzes whose unused media files were already cleared in this visit (app/open-quiz.ts). */
  readonly swept: Set<string>;
  /** The question whose kind or answer type was just changed: its editor says that new questions of the round now start like it. */
  stickyFor: string | null;
  /** Which of the two was changed: the line stands under that picker. */
  stickyPart: "kind" | "answer";
  /** A new question that started as another kind or answer type than text and open answer: its editor says so (audit 2026-12-11, B-08). */
  startedLike: string | null;
  /** What is typed in "Find a question" and what it searches: a round, or in the workspace the quiz (screens/question-find.ts). */
  found: { readonly round: string; readonly text: string } | null;
  /** The outline's texts are hidden (the workspace's eye): shown until it is pressed, kept while the page lives. */
  hidesOutline: boolean;
  /** The quiz's "Quiz file and more" is open. */
  isMoreOpen: boolean;
  /** The field the next screen focuses is selected whole (a new round's name: typing replaces it). */
  selectNext: boolean;
  /** What the last answer taken from an assistant had adjusted, and the quiz it went into (screens/adjusted-note.ts). */
  adjusted: { readonly quiz: string; readonly text: string } | null;
  /** The first question of a first quiz made by hand, shown in the editor's simple form (screens/editor-guide.ts). */
  guided: GuidedQuestion | null;
  /** The quiz whose guided first question was just done: its page says once that it is ready to play (screens/quiz.ts). */
  handOver: string | null;
  /** The workspace on show; `null` on every other screen and in a narrow window. */
  workspace: WorkspaceView | null;
  /** The workspace was on show and the window became narrower: the steps above the screen on show are still to be laid under it. */
  isLeavingDesk: boolean;
  /** The browser was asked to keep this site's storage (once, with the first media file). */
  hasAskedToKeep: boolean;
  /** "Use Quizmage's music" is downloading (screens/quiz-pack.ts): kept here, so a redraw shows its progress and Cancel. */
  packRun: PackRun | null;
  /** The pack's button takes the focus when it is drawn next (a run ended while the focus was on its controls). */
  isPackFocus: boolean;
}

/** A download of Quizmage's music in progress. */
export interface PackRun {
  /** The quiz it fills. */
  readonly quiz: string;
  /** Cancel. */
  readonly stop: AbortController;
  /** What its status line says ("Downloading music 3 of 12…"). */
  text: string;
}

/** What "Connect an assistant" adds to the creator's screens (docs/agents/PLAN.md AG-03). */
export interface AgentHook {
  /** Its line in the Quiz creator's own menu: a new button for each drawing of the library. */
  entry(): HTMLElement;
}

/** One mounted creator. */
export interface App {
  readonly host: HTMLElement;
  readonly context: MiniAppContext;
  readonly signal: AbortSignal;
  readonly store: QuizStore;
  readonly saver: Saver;
  /** The open quiz's media files as addresses the slide can load. */
  readonly media: MediaUrls;
  /** Core's registries and id source: every edit goes through them. */
  readonly env: Env;
  /** The UI halves of the registries; empty until the quiz screens are loaded (`screens`). */
  ui: UiRegistries;
  /** The screens of a quiz (screens/deck.ts), once loaded; the library needs none of them. */
  screens: DeckScreens | null;
  readonly nav: Navigator;
  readonly view: ViewState;
  lang: Lang;
  t: Translate;
  route: Route;
  /** The library's lines; `null` while they load, `"error"` when the browser refused storage. */
  library: readonly QuizSummary[] | "error" | null;
  /** The open quiz (every screen but the library). */
  current: StoredQuiz | null;
  /** "Connect an assistant" once its beta switch is on and its code has arrived (agent/agent.ts); `null` for everyone else. */
  agent: AgentHook | null;
  /** Draws the screen of `route` again; then focuses the element with this `data-focus` value. */
  draw(focus?: string): void;
  /** Loads what a screen needs and shows it, on a new history entry or in the current one; then focuses `focus` (default: the screen's title). */
  go(route: Route, mode?: "push" | "replace", focus?: string | null): void;
  /**
   * As {@link App.go}, for a move a person makes to a screen that already exists and that a reload restores whole (a quiz,
   * a round, a question, Play): the host may carry a waiting new version on it — it reloads the page, which lands on the
   * screen (contract `shell.passMove`). Nothing may be handed to the screen in memory.
   */
  open(route: Route, mode?: "push" | "replace", focus?: string | null): void;
  /** Settles once the newest screen asked for (by `go` or a move through the history) is drawn. */
  shown(): Promise<void>;
  /**
   * Applies an edit of the open quiz and saves it soon; `false` when nothing changed.
   * @param next - the quiz after the edit
   * @param media - the descriptions of its files, when the edit added one
   */
  change(next: Quiz, media?: readonly MediaEntry[]): boolean;
}
