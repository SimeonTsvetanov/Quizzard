// The checklist of one quiz's wanted files for this visit (agents media SPEC §7): its rows (rows.ts) and the files on
// their way into them, one after another. It draws nothing and knows no element: the quiz screen's line (line.ts) and the
// sheet (sheet.ts) show it. What is filled is in the quiz and saved at once; only a picked file that is not in yet lives
// here, so a reload loses no more than that pick.
import { type Question, findQuestion, withMedia } from "@simeonts/quizzard-quiz-core";
import { type WantedSlot, fillWanted, matchFiles } from "@simeonts/quizzard-quiz-core/wanted";
import type { App } from "../app/state.ts";
import { updateHold, whileHeld } from "../dom/update-hold.ts";
import { WANTED_WORDS } from "../i18n/wanted.ts";
import { canCut } from "../media/cut/can-cut.ts";
import { offerUndo } from "../screens/common.ts";
import { fileType, questionFiles } from "../screens/editor-files.ts";
import { SLOTS } from "../screens/file-slot.ts";
import type { StoredQuiz } from "../storage/store.ts";
import { type FillResult, canStillBeCut, fillSlot, undoFill } from "./fill.ts";
import { type Known, type WantedRow, rowsOf } from "./rows.ts";

/** Told that a row's cut went on (`key`), or that anything else changed (`null`). */
export type ChecklistListener = (key: string | null) => void;

/** Whether a file can still be read: a phone may take a picked one away again. */
function isReadable(file: File): Promise<boolean> {
  return file.slice(0, 1).arrayBuffer().then(() => true, () => false);
}

/** The wanted files of one quiz. Its rows are empty while another quiz, or none, is open. */
export class Checklist {
  readonly quizId: string;
  readonly #app: App;
  readonly #known = new Map<string, Known>();
  readonly #listeners = new Set<ChecklistListener>();
  #unplaced: readonly File[] = [];
  #unfit: readonly string[] = [];
  #isPumping = false;

  constructor(app: App, quizId: string) {
    this.#app = app;
    this.quizId = quizId;
  }

  /** Every row, in play order. */
  rows(): readonly WantedRow[] {
    const stored = this.#stored();
    return stored ? rowsOf(stored, this.#known, this.#app.env.registries) : [];
  }

  /** The picked files no row fits by name, in the order they were picked. */
  unplaced(): readonly File[] {
    return this.#unplaced;
  }

  /** The rows such a file can go to: open, and of its type. */
  rowsFor(file: File): readonly WantedRow[] {
    return this.rows().filter((row) => row.state.kind === "open" && row.slot.wanted.type === fileType(file));
  }

  /** The names of the picked files that no row waits for. */
  unfit(): readonly string[] {
    return this.#unfit;
  }

  /** Puts several files where their names say; the others are asked about ({@link unplaced}) or named ({@link unfit}). */
  pickMany(files: readonly File[]): void {
    const slots = this.rows().map((row) => ({ wanted: row.slot.wanted, row }));
    const { matched } = matchFiles(slots, files.map((file) => ({ name: file.name, type: fileType(file), file })));
    // Matched against the whole list, for a leading number means a place in it; a row that has its file keeps it.
    const placed = matched.filter(({ slot }) => slot.row.state.kind === "open");
    for (const { slot, file } of placed) this.#put(slot.row.key, file.file);
    const named = new Set(matched.map(({ file }) => file.file));
    const asked = files.filter((file) => !named.has(file) && this.rowsFor(file).length > 0);
    const used = new Set([...placed.map(({ file }) => file.file), ...asked]);
    this.#unplaced = [...this.#unplaced, ...asked];
    this.#unfit = files.filter((file) => !used.has(file)).map((file) => file.name);
    this.#tell(null);
    void this.#pump();
  }

  /** Puts a file into a row, after those already on their way. */
  fill(key: string, file: File): void {
    this.#put(key, file);
    this.#tell(null);
    void this.#pump();
  }

  /** Leaves an unplaced file out. */
  skip(file: File): void {
    this.#unplaced = this.#unplaced.filter((one) => one !== file);
    this.#tell(null);
  }

  /** Stops a row's file on its way; the row is open again. */
  cancel(key: string): void {
    const one = this.#known.get(key);
    if (one?.kind === "working") one.stop.abort();
    if (one?.kind !== "waiting") return;
    this.#known.delete(key);
    this.#tell(null);
  }

  /**
   * Takes a row's file off, at once and with Undo; the question waits again. Only the clip the row was filled with:
   * when the place got another file since, in the editor, that one stays and the row says so.
   */
  takeOff(key: string): void {
    const app = this.#app;
    const one = this.#known.get(key);
    const row = this.#row(key);
    if (one?.kind !== "filled" || row?.state.kind !== "filled") return;
    const { entry } = row.state;
    const { questionId, place, wanted } = row.slot;
    if (entry.id !== one.entryId || !undoFill(app, { before: one.before, place, entry })) {
      this.#known.set(key, { ...one, text: WANTED_WORDS[app.lang].notTakenOff });
      this.#tell(null);
      return;
    }
    this.#known.delete(key);
    this.#tell(null); // before the toast, which gives the focus back to what has it now
    offerUndo(app, app.t(`media.removed.${wanted.type}`), (quiz) => fillWanted(quiz, questionId, place, entry.id, app.env.registries, wanted), () => {
      const now = app.current;
      if (now) app.change(now.quiz, withMedia(now.media, entry));
      // Another file is there already: that one stays, and the row shows it.
      if (this.#fileAt(row.slot) === entry.id) this.#known.set(key, one);
      this.#tell(null);
    });
  }

  /** Whether a row's clip — or the file it could not take — can be cut in the window. */
  canRecut({ slot, state }: WantedRow): boolean {
    return canCut(slot.wanted.type) && (state.kind === "filled" || (state.kind === "open" && state.cut !== null));
  }

  /**
   * Opens the cut window around the part a row has: on the file that was picked while it can be read, so that a cut can
   * grow again, else on the stored clip.
   * @param key - the row
   * @param signal - closes the window
   */
  async recut(key: string, signal: AbortSignal): Promise<void> {
    const app = this.#app;
    const one = this.#known.get(key);
    const row = this.#row(key);
    const question = row && this.#question(row.slot.questionId);
    if (!row || !question || (one?.kind !== "filled" && one?.kind !== "open")) return;
    const { slot, state } = row;
    const picked = one.kind === "filled" ? one.file : one.cut;
    if (picked === null) return;
    const entry = state.kind === "filled" ? state.entry : undefined;
    // Another file put there since, in the editor: that one is cut, not the one that was picked here.
    const isStillPicked = entry === undefined || (entry.source?.name ?? entry.name) === picked.name;
    const file = isStillPicked && (await isReadable(picked)) ? picked : null;
    const files = questionFiles(app, slot.questionId, slot.place, () => { this.#tell(null); });
    const message = file === null && entry === undefined
      ? app.t("media.failed")
      : await whileHeld(updateHold(app.context), () => files.cut(file, signal, file === null ? undefined : (entry?.source ?? slot.wanted)));
    const now = this.#fileAt(slot);
    if (now !== undefined && now !== question[SLOTS[slot.place].field]?.id) this.#known.set(key, { kind: "filled", slot, before: one.kind === "filled" ? one.before : question, file: picked, entryId: now, text: null });
    else if (message !== null) this.#known.set(key, { ...one, text: message });
    this.#tell(null);
  }

  /** Whether files are being put in right now. */
  isBusy(): boolean {
    return this.#isPumping;
  }

  /** Goes on with the files that were left when the quiz was left or a game began. */
  resume(): void {
    if (this.#next() !== null) void this.#pump();
  }

  /**
   * Told that the quiz was changed by somebody else — an assistant's edit, an Undo of another screen — so whoever shows
   * the rows draws them again from the quiz as it is now; files left on their way go on where they still have a place.
   */
  quizChanged(): void {
    this.#tell(null);
    this.resume();
  }

  /**
   * Tells `listener` about every change.
   * @returns the way to stop
   */
  subscribe(listener: ChecklistListener): () => void {
    this.#listeners.add(listener);
    return () => { this.#listeners.delete(listener); };
  }

  #tell(key: string | null): void {
    for (const listener of [...this.#listeners]) listener(key);
  }

  #stored(): StoredQuiz | null {
    const { current } = this.#app;
    return current?.quiz.id === this.quizId ? current : null;
  }

  #row(key: string): WantedRow | undefined {
    return this.rows().find((row) => row.key === key);
  }

  /** The id of the file a row's place has now. */
  #fileAt({ questionId, place }: Pick<WantedSlot, "questionId" | "place">): string | undefined {
    return this.#question(questionId)?.[SLOTS[place].field]?.id;
  }

  #question(questionId: string): Question | undefined {
    const stored = this.#stored();
    return stored ? findQuestion(stored.quiz, questionId)?.question : undefined;
  }

  #put(key: string, file: File): void {
    this.#known.delete(key); // the last picked goes last
    this.#known.set(key, { kind: "waiting", file });
    this.#unplaced = this.#unplaced.filter((one) => one !== file);
  }

  /** The next file to put in: none while the quiz is not open or a game is on — it waits for {@link resume}. */
  #next(): { readonly row: WantedRow; readonly file: File } | null {
    if (this.#app.signal.aborted || this.#app.route.screen === "play") return null;
    const rows = this.rows();
    for (const [key, one] of this.#known) {
      const row = rows.find((candidate) => candidate.key === key);
      if (row && one.kind === "waiting") return { row, file: one.file };
    }
    return null;
  }

  /** Puts the files in one after another: each is weighed against what the quiz holds by then. */
  async #pump(): Promise<void> {
    if (this.#isPumping) return;
    this.#isPumping = true;
    await whileHeld(updateHold(this.#app.context), async () => {
      for (let job = this.#next(); job !== null; job = this.#next()) await this.#run(job.row, job.file);
      this.#isPumping = false;
    });
    this.#nameTheLeft();
    this.#tell(null);
  }

  /** When every row of its type has a file by now, nobody is asked where one more should go: it is named. */
  #nameTheLeft(): void {
    if (!this.#stored()) return;
    const left = this.#unplaced.filter((file) => this.rowsFor(file).length === 0);
    this.#unplaced = this.#unplaced.filter((file) => !left.includes(file));
    this.#unfit = [...this.#unfit, ...left.map((file) => file.name)];
  }

  async #run(row: WantedRow, file: File): Promise<void> {
    const { key, slot } = row;
    const stop = new AbortController();
    this.#known.set(key, { kind: "working", file, share: null, stop });
    this.#tell(null);
    const onProgress = (share: number): void => {
      if (this.#known.get(key)?.kind !== "working") return;
      this.#known.set(key, { kind: "working", file, share, stop });
      this.#tell(key);
    };
    try {
      this.#settle(row, file, await fillSlot({ app: this.#app, questionId: slot.questionId, place: slot.place, file, signal: stop.signal, onProgress }));
    } catch (error) {
      // Kept for the reports from phones; the row says that it did not work, and the next file still goes in.
      console.error("Quizmage: the file could not be added", error);
      this.#known.set(key, { kind: "open", text: this.#app.t("media.failed"), cut: null });
    }
    this.#tell(null);
  }

  /** Keeps what became of a row's file. */
  #settle({ key, slot }: WantedRow, file: File, result: FillResult): void {
    if (this.#known.get(key)?.kind !== "working") return; // the place got its old clip back meanwhile (Undo)
    if (result.ok) this.#known.set(key, { kind: "filled", slot, before: result.before, file, entryId: result.entry.id, text: result.text });
    else if (result.reason === "gone" && !this.#stored()) this.#known.set(key, { kind: "waiting", file });
    else if (result.reason === "gone" || result.reason === "stopped") this.#known.delete(key);
    else this.#known.set(key, { kind: "open", text: result.text, cut: canStillBeCut(result, slot.wanted.type) ? file : null });
  }
}

/** The checklists of each mounted creator, by quiz: kept for the visit, so the sheet can be closed while files go in. */
const LISTS = new WeakMap<App, Map<string, Checklist>>();

/**
 * The checklist of a quiz: the same one for the whole visit.
 * @param app - the mounted creator
 * @param quizId - the quiz
 */
export function checklistOf(app: App, quizId: string): Checklist {
  const lists = LISTS.get(app) ?? new Map<string, Checklist>();
  LISTS.set(app, lists);
  const list = lists.get(quizId) ?? new Checklist(app, quizId);
  lists.set(quizId, list);
  return list;
}

/**
 * Tells a quiz's checklist that the quiz was changed from outside ({@link Checklist.quizChanged}) — when this visit has
 * one: a quiz nobody opened "Files to add" or the line for has nothing to draw again.
 * @param app - the mounted creator
 * @param quizId - the quiz that was changed
 */
export function tellChecklist(app: App, quizId: string): void {
  LISTS.get(app)?.get(quizId)?.quizChanged();
}
