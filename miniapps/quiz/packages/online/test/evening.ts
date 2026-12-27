// A random evening for round-evening.property.test.ts: what the teams, the host and the network do, turn by turn, and what
// the test remembers of it to hold the phones' words against (docs/online/EARLIER-ANSWERS.md "Review 2026-12-27").
import { vi } from "vitest";
import { phoneAnswerView, phoneHandedIn, phoneLateBefore } from "@simeonts/quizzard-quiz-online-core";
import { RoundGame, type TeamPhone, written } from "./round-game.ts";

/** The text of an answer; `null` = none, or cleared. */
type Text = string | null;
type Given = NonNullable<ReturnType<typeof phoneAnswerView>>["given"];

/** How long the game says what comes before its own step (the player's `CUE_MS`). */
const CUE_MS = 2500;

const textOf = (given: Given | undefined): Text => (given?.type === "open" ? given.text : null);

/** What the test knows of one team. */
interface Tracked {
  /** The team's last word on each question, with the sheet its phone had then; none once the phone could not know it. */
  readonly typed: Map<string, { readonly text: Text; readonly sheet: string }>;
  /** The team left the game: its id, and what the host held for it then. */
  left?: { readonly teamId: string; readonly held: Readonly<Record<string, string>> };
}

/** One random evening: a game of two rounds and everything that happens to it. */
export class Evening {
  private readonly teams = new Map<TeamPhone, Tracked>();
  /** The live sheet the host has not left since the last check: it must still be open. */
  private stayed: { readonly key: string; readonly round: string } | null = null;
  /** The number of the last sheet of a game started again: what was typed on it or before is of a game that is no more. */
  private over = 0;
  private value = 0;
  /** The rounds that ended with no press of the host: there must be none (EARLIER-ANSWERS E3). */
  private readonly endedAlone: string[] = [];
  /**
   * How many answers were compared with the host's sheet; how many changes were told as late or missing; how often the game
   * went on by itself inside an open round (`went`), and stayed on its last question with the time up (`stayed`).
   */
  readonly seen = { held: 0, told: 0, left: 0, went: 0, stayed: 0 };

  private constructor(private readonly game: RoundGame, private readonly rng: () => number) {}

  /** Opens the game, on the first question. */
  static async open(rng: () => number): Promise<Evening> {
    const game = await RoundGame.open([written("a", 1 + Math.floor(rng() * 4)), written("b", 2)], 1 + Math.floor(rng() * 3));
    game.goTo("question", "aq1");
    return new Evening(game, rng);
  }

  /** One turn: a phone, the host, the network, or a late team. */
  turn(): void {
    const { game, rng } = this;
    game.room.now += 700;
    const phone = game.phones[Math.floor(rng() * game.phones.length)];
    const dice = rng();
    if (dice < 0.02 && game.phones.length < 5) game.join();
    else if (dice < 0.5 && phone !== undefined) this.phoneTurn(phone);
    else if (dice < 0.75) game.room.letThrough(1 + Math.floor(rng() * 3));
    else if (dice < 0.8) this.linkTurn();
    else this.hostTurn();
    for (const each of game.phones) each.hear();
    this.watch();
  }

  /** Every link is back and everything has arrived. */
  calm(): void {
    const { game } = this;
    // Twice: the host's own link may need its timer first, and a phone answers what it hears.
    for (let round = 0; round < 2; round += 1) {
      game.room.now += 20_000;
      vi.advanceTimersByTime(40_000);
      for (const phone of game.phones) if (!phone.isOn && !this.hasLeft(phone)) phone.connect();
      game.settle();
      this.watch();
    }
  }

  /** What is wrong with what the phones say, now that everything has settled; empty = nothing. */
  wrongs(): readonly string[] {
    const { game } = this;
    const wrong = game.phones.flatMap((phone, place) => (this.hasLeft(phone) ? this.leftWrongs(phone) : this.phoneWrongs(phone, place)).map((what) => `team ${String(place + 1)}: ${what}`));
    const { sheet } = game.online;
    if (this.stayed !== null && (sheet?.key !== this.stayed.key || sheet.shut === true)) wrong.push(`sheet ${this.stayed.key} was closed though the host never left its round`);
    this.stayed = null;
    this.watch();
    wrong.push(...this.endedAlone.splice(0));
    return wrong;
  }

  /** The pages show the teams what came too late: it need not be told again. */
  showLate(): void {
    for (const phone of this.game.phones) {
      for (const { question } of phoneLateBefore(phone.model)) this.of(phone).typed.delete(question.id);
      for (const q of phoneHandedIn(phone.model)?.late ?? []) this.of(phone).typed.delete(q);
      phone.input({ type: "lateShown" });
    }
  }

  close(): void { this.game.close(); }

  private of(phone: TeamPhone): Tracked {
    const known = this.teams.get(phone) ?? { typed: new Map() };
    this.teams.set(phone, known);
    return known;
  }

  private hasLeft(phone: TeamPhone): boolean { return this.of(phone).left !== undefined; }

  /** Follows whether the host stays among the questions of the live sheet's round. */
  private watch(): void {
    const { sheet } = this.game.online;
    const { screens, index } = this.game.state;
    const round = screens[index]?.screen === "question" ? screens[index].roundId : undefined;
    if (round !== this.stayed?.round) this.stayed = null;
    if (this.stayed === null && sheet !== undefined && sheet.round === round && sheet.shut !== true && sheet.leaving !== true) this.stayed = { key: sheet.key, round };
  }

  private phoneTurn(phone: TeamPhone): void {
    if (this.hasLeft(phone)) return;
    const { rng, game } = this;
    const dice = rng();
    if (!phone.isOn && dice < 0.15) { phone.connect(); return; }
    if (phone.isOn && dice < 0.12) { this.drop(phone, dice < 0.05); return; }
    if (phone.isOn && dice < 0.125 && game.phones.length > 1) { this.leave(phone); return; }
    const open = [...phone.model.answers, ...phone.model.earlier];
    const picked = open[Math.floor(rng() * open.length)];
    const sheet = phone.model.sheet?.round;
    if (picked === undefined || sheet === undefined) return;
    this.value += 1;
    const text = rng() < 0.15 ? null : `v${String(this.value)}`;
    this.of(phone).typed.set(picked.q, { text, sheet });
    phone.type(picked.q, text);
  }

  /** The phone's socket is lost; a reload also loses what was still on its way, and what the page alone knew. */
  private drop(phone: TeamPhone, isReload: boolean): void {
    if (isReload) this.forget(phone);
    phone.drop(isReload);
  }

  /** What only the page knew is gone with it: the changes the room had not saved. */
  private forget(phone: TeamPhone): void {
    const { typed } = this.of(phone);
    for (const [q, { text, sheet }] of typed) {
      const saved = phone.model.sheet?.round === sheet ? phone.model.sheet.confirmed.find((answer) => answer.q === q) : undefined;
      if (saved === undefined || textOf(saved.given) !== text) typed.delete(q);
    }
  }

  private leave(phone: TeamPhone): void {
    // What a lock gathered before is on the host's sheet first: it is that which stays. An away host has yet to hear it.
    this.game.settle();
    if (this.game.online.link !== "on") return;
    const place = this.game.phones.indexOf(phone);
    const [teamId, held] = [this.game.teamId(place), this.game.counted(place)];
    phone.input({ type: "leave" });
    if (phone.model.link === "gone") this.of(phone).left = { teamId, held };
  }

  private linkTurn(): void {
    const { rng, game } = this;
    const dice = rng();
    if (dice < 0.45) game.room.cutHost();
    else if (dice < 0.8) vi.advanceTimersByTime(40_000);
    else if (dice < 0.93) game.reload();
    else this.restartRoom();
  }

  /**
   * The room restarts: what no lock had gathered yet is gone with the sockets. A phone still open says so itself; one that
   * was away for it all, or reloads later, cannot know, so the test asks nothing of what was typed before.
   */
  private restartRoom(): void {
    this.game.room.reset();
    for (const phone of this.game.phones) {
      phone.cut();
      this.of(phone).typed.clear();
    }
  }

  private hostTurn(): void {
    const { rng, game } = this;
    const { screens, teams } = game.state;
    const dice = rng();
    const last = screens.findIndex((screen) => screen.screen === "tie") - 1;
    // The final screen (the tie's too, when there is none) ends the room for the phones: these evenings go on.
    if (dice < 0.45) { if (game.state.index < last) game.press({ type: "next" }); }
    else if (dice < 0.65) game.press({ type: "back" });
    else if (dice < 0.8) game.press({ type: "jump", index: this.jumpTo(last) });
    else if (dice < 0.88) this.timePasses();
    else if (dice < 0.97) this.typePoints(teams[Math.floor(rng() * teams.length)]?.id ?? "");
    else this.startAgain();
  }

  /** The time runs out, and the game's own step with it: on to the round's next question, never out of an open round. */
  private timePasses(): void {
    const { game } = this;
    const { sheet: before, pending } = game.online;
    const { index } = game.state;
    if (game.state.timer.status !== "running") game.press({ type: "timerToggle" });
    game.press({ type: "tick", ms: game.state.timer.leftMs + 1 });
    const isLast = game.state.timer.status === "done";
    game.press({ type: "tick", ms: CUE_MS });
    if (before === undefined || before.shut === true || before.leaving === true || pending !== undefined) return;
    const { sheet: after } = game.online;
    if (after?.key !== before.key || after.shut === true || after.leaving === true) this.endedAlone.push(`round ${before.round} (${before.key}) ended by itself on screen ${String(index)}`);
    else if (game.online.pending !== undefined) this.seen.went += 1;
    else if (isLast) this.seen.stayed += 1;
  }

  /** A screen to jump to: any before `last`, or — every second time — a question, straight from one round into another. */
  private jumpTo(last: number): number {
    const { screens } = this.game.state;
    const questions = screens.flatMap((screen, index) => (screen.screen === "question" ? [index] : []));
    const picked = this.rng() < 0.5 ? questions[Math.floor(this.rng() * questions.length)] : undefined;
    return picked ?? 2 + Math.floor(this.rng() * (last - 1));
  }

  private typePoints(teamId: string): void {
    this.game.press({ type: "setScore", roundId: this.rng() < 0.7 ? "a" : "b", teamId, value: 3 });
    // Points by hand for every team end the round for the phones, as at the table.
    this.stayed = null;
  }

  /** "Start the game again": the old game's answers are gone, at the host's word. */
  private startAgain(): void {
    this.game.press({ type: "restart" });
    this.stayed = null;
    this.over = this.game.online.sheetNo ?? 0;
    for (const tracked of this.teams.values()) {
      if (tracked.left !== undefined) tracked.left = { ...tracked.left, held: {} };
    }
  }

  /** A team that left keeps what the host held for it. */
  private leftWrongs(phone: TeamPhone): readonly string[] {
    const { left } = this.of(phone);
    const answers = this.game.online.sheets[left?.teamId ?? ""]?.answers ?? {};
    return Object.entries(left?.held ?? {}).flatMap(([q, text]) => {
      this.seen.left += 1;
      return textOf(answers[q]) === text ? [] : [`left with ${q} "${text}", the host has "${String(textOf(answers[q]))}"`];
    });
  }

  private phoneWrongs(phone: TeamPhone, place: number): readonly string[] {
    if (phone.model.link !== "on") return [`is ${phone.model.link}, not in the room (${String(phone.model.bye)})`];
    const handedIn = phoneHandedIn(phone.model);
    const waiting = handedIn?.state === "waiting" ? ["still waits for the quizmaster"] : [];
    return [...waiting, ...(handedIn?.state === "held" ? this.heldWrongs(phone, place) : []), ...this.typedWrongs(phone, place)];
  }

  /** What a phone calls "held" is on the host's sheet, answer by answer. */
  private heldWrongs(phone: TeamPhone, place: number): readonly string[] {
    const counted = this.game.counted(place);
    const { questions = [], confirmed = [] } = phone.model.sheet ?? {};
    return questions.flatMap(({ id }) => {
      this.seen.held += 1;
      const [mine, theirs] = [textOf(confirmed.find((answer) => answer.q === id)?.given), counted[id] ?? null];
      return mine === theirs ? [] : [`"held", yet ${id} is "${String(mine)}" here and "${String(theirs)}" at the host`];
    });
  }

  /**
   * What the team reads for a question of a sheet that is not shut; `undefined` for another sheet. While a question closed
   * before is on the screen the phone shows no sheet, yet the room keeps it, with what it saved, and the phone what it
   * could not send yet; a page opened again meanwhile knows nothing of it until the sheet is back (`isKnown` = false).
   */
  private openText({ model }: TeamPhone, key: string, q: string): { readonly text: Text; readonly isKnown: boolean } | undefined {
    const { sheet: live } = this.game.online;
    if (live?.key !== key || live.shut === true) return undefined;
    const hidden = model.past.find((sheet) => sheet.round === key);
    if (hidden === undefined && model.sheet === null) return { text: null, isKnown: false };
    const kept = hidden?.late.find((change) => change.q === q && change.shown !== true) ?? hidden?.confirmed.find((answer) => answer.q === q);
    return { text: textOf((phoneAnswerView(model, q) ?? kept)?.given), isKnown: true };
  }

  /** The team's last word on each question counts, is still open, or the phone says that it does not count. */
  private typedWrongs(phone: TeamPhone, place: number): readonly string[] {
    const { model } = phone;
    const counted = this.game.counted(place);
    const handedIn = phoneHandedIn(model);
    // Said once is said: "missing" belongs to the round on show, and is not repeated in the next.
    for (const q of handedIn?.missing ?? []) this.of(phone).typed.delete(q);
    const told = new Set([...(handedIn?.late ?? []), ...phoneLateBefore(model).map(({ question }) => question.id)]);
    return [...this.of(phone).typed].flatMap(([q, { text, sheet }]) => {
      if (Number(sheet.slice(1)) <= this.over) return [];
      const open = this.openText(phone, sheet, q);
      const isOpen = open !== undefined && (open.text === text || !open.isKnown);
      if (told.has(q)) this.seen.told += 1;
      return isOpen || told.has(q) || (counted[q] ?? null) === text ? [] : [`${q} "${String(text)}" is lost without a word; the host has "${String(counted[q] ?? null)}"`];
    });
  }
}
