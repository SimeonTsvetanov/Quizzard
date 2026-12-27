// Shared by the tests of a round's open answers (docs/online/EARLIER-ANSWERS.md): the real host game and session, the
// room's own machine and real phone models, joined over the fake room — so what a phone says it has handed in can be
// held against what the host's game really counts. Time and what is on its way are the test's.
import type { QuizFile, Round } from "@simeonts/quizzard-quiz-core/play";
import { type PhoneInput, type PhoneModel, type PhonePicture, PROTOCOL, type PhoneDown, phoneModel, phoneStart } from "@simeonts/quizzard-quiz-online-core";
import { type GameAction, type GameState, step } from "@simeonts/quizzard-quiz-player";
import { type ExtensionHost, screenKinds } from "@simeonts/quizzard-quiz-player/kit";
import { type GameExtension, type Online, type Session, type SessionOptions, createSession, gameExtension, onlineOf, readHostKey, withOnline } from "../src/host/index.ts";
import { FakeRoom } from "./fake-room.ts";
import { playerOf } from "./player-host.ts";
import { gameOf, quizFile, quizOf } from "./quiz.ts";
import { LABELS, indexOf } from "./two-questions.ts";

const DEFAULTS = { seconds: 10, points: { value: 1 }, questionKind: "text", answerType: "open" };

/** A standard round of `count` written questions: `<id>q1`, `<id>q2`, … */
export function written(id: string, count: number, prompt = "?"): Round {
  return { id, kind: "standard", name: id, defaults: DEFAULTS, questions: Array.from({ length: count }, (_, index) => ({ id: `${id}q${String(index + 1)}`, kind: "text", prompt, answer: { type: "open", text: "right" } })) };
}

/** A Golden pyramid: `<id>q1` … `<id>q4`, asking one to four answers. */
export function pyramid(id: string): Round {
  return { id, kind: "pyramid", name: id, defaults: DEFAULTS, questions: [1, 2, 3, 4].map((asks) => ({ id: `${id}q${String(asks)}`, kind: "text", prompt: "?", answer: { type: "list", items: Array.from({ length: asks }, (_, index) => `Item ${String(index)}`) } })) };
}

/** A picture as a phone page of before the feature reads it: its readers keep only the fields they know. */
function asOldPhone(picture: PhonePicture): PhonePicture {
  const { v, state, now, lang, name, hero, n, ends, own, ownMore, show } = picture;
  const plain = (answer: NonNullable<typeof own>): NonNullable<typeof own> => ({ q: answer.q, given: answer.given, final: answer.final });
  const known = ({ q, more, clock, paused }: Extract<typeof show, { at: "question" }>): typeof show => ({ at: "question", q, ...(more === undefined ? {} : { more }), clock, ...(paused === undefined ? {} : { paused }) });
  return { v, state, now, lang, name, hero, n, ends, show: show.at === "question" ? known(show) : show, ...(own === undefined ? {} : { own: plain(own) }), ...(ownMore === undefined ? {} : { ownMore: ownMore.map(plain) }) };
}

/** One phone: its model, and the socket of the fake room it is on. */
export class TeamPhone {
  model: PhoneModel = phoneStart();
  private conn: string | null = null;
  private sockets = 0;
  private read = 0;

  /** `isOld`: the page of before the earlier answers. */
  constructor(private readonly room: FakeRoom, readonly name: string, readonly hero: string, private readonly isOld = false) {}

  get isOn(): boolean { return this.conn !== null; }

  /** A new socket; a phone with no seat joins, one with a seat comes back. */
  connect(): void {
    this.sockets += 1;
    this.conn = `${this.name}#${String(this.sockets)}`;
    this.input({ type: "connect" });
    if (this.model.link === "looking") this.input({ type: "join", name: this.name, hero: this.hero });
  }

  /** The socket is lost; on a `reload` the page keeps only its seat and token. */
  drop(reload = false): void {
    if (this.conn !== null) this.room.closePhone(this.conn);
    this.conn = null;
    const { seat, token } = this.model;
    if (reload) this.model = phoneStart(seat === null || token === null ? null : { seat, token });
    else this.input({ type: "drop" });
  }

  /** The room restarted under it: its socket is gone, and nobody told the room. */
  cut(): void {
    this.conn = null;
    this.input({ type: "drop" });
  }

  /** The team gives an answer to a question (`null` clears it). */
  type(q: string, value: string | null): void {
    this.input({ type: "answer", q, given: value === null ? null : { type: "open", text: value } });
  }

  /** One input: what the model sends goes to the room, whose answers are read at once. */
  input(input: PhoneInput): void {
    const stepped = phoneModel(this.model, input, 0);
    this.model = stepped.model;
    if (this.conn !== null && stepped.send.length > 0) this.room.phone(this.conn, ...stepped.send);
    this.hear();
  }

  /** Reads what the room has sent since. */
  hear(): void {
    while (this.read < this.room.toPhones.length) {
      const sent = this.room.toPhones[this.read];
      this.read += 1;
      if (sent?.to === this.conn) this.heard(sent.message);
    }
  }

  private heard(message: PhoneDown): void {
    if (this.isOld && message.t === "receipt") return; // a frame it cannot read is dropped
    const isPicture = message.t === "picture" || message.t === "joined";
    const known = this.isOld && isPicture ? { ...message, picture: asOldPhone(message.picture) } : message;
    this.input({ type: "down", frame: { v: PROTOCOL, message: known } });
  }
}

/** What a game is opened with. */
export interface RoundOptions extends Partial<SessionOptions> {
  /** The phones of before the feature, by their place. */
  readonly oldPhones?: readonly number[];
  /** `false` = stay in the lobby; left out = Start is pressed. */
  readonly isStarted?: boolean;
}

/** A running game, its room and its phones. */
export class RoundGame {
  readonly room = new FakeRoom();
  player: ExtensionHost;
  private key: string | null = null;
  private extension: GameExtension;
  private session: Session;
  private detach: () => void;

  private constructor(readonly file: QuizFile, readonly options: RoundOptions, readonly phones: TeamPhone[]) {
    [this.extension, this.session] = this.made(options);
    const game = gameOf(file, 2);
    this.player = this.running(step(game, { type: "jump", index: indexOf(game, "teams") }, screenKinds, quizOf(file)));
    this.detach = this.session.attach(this.player);
  }

  /** Opens the room, seats `teams` phones and presses Start; the switch is on unless `options` say otherwise. */
  static async open(rounds: readonly Round[], teams = 2, options: RoundOptions = {}): Promise<RoundGame> {
    const game = new RoundGame(quizFile(rounds), { earlierAnswers: "round", ...options }, []);
    await game.session.open();
    game.settle();
    for (let index = 0; index < teams; index += 1) game.join(options.oldPhones?.includes(index) === true);
    game.settle();
    if (options.isStarted !== false) game.next();
    return game;
  }

  /** The host's side of a page just loaded: the game's reducer and its session with the room. */
  private made(options: Partial<SessionOptions>): [GameExtension, Session] {
    const quiz = quizOf(this.file);
    const game = gameExtension({ quiz, key: () => this.key });
    const session = createSession(
      { quiz, rooms: "https://rooms.test", site: "https://quizmage.test", lang: "en", labels: LABELS, createSocket: this.room.createSocket, fetch: this.room.fetch, random: () => 0, ...options },
      { apply: (state, action) => game.apply(state, action, screenKinds), key: () => this.key, setKey: (given) => { this.key = given; } },
    );
    return [game, session];
  }

  private running(game: GameState): ExtensionHost {
    const wrapped = this.extension.step(step);
    return playerOf((state, action) => wrapped(state, action, screenKinds, quizOf(this.file)), game);
  }

  /** A new phone comes in. */
  join(isOld = false): TeamPhone {
    const no = this.phones.length + 1;
    const phone = new TeamPhone(this.room, `Team ${String(no)}`, `hero-${String(no)}`, isOld);
    this.phones.push(phone);
    phone.connect();
    return phone;
  }

  /** The phone at a place, from 0. */
  phone(index: number): TeamPhone {
    const phone = this.phones[index];
    if (phone === undefined) throw new Error(`no phone ${String(index)}`);
    return phone;
  }

  /** Everything on its way arrives. */
  settle(): void {
    this.room.settle();
    for (const phone of this.phones) phone.hear();
  }

  /** The host presses; nothing arrives until {@link settle}. */
  press(action: GameAction): void { this.player.dispatch(action); }
  next(): void { this.press({ type: "next" }); this.settle(); }
  back(): void { this.press({ type: "back" }); this.settle(); }
  goTo(screen: string, id = ""): void { this.press({ type: "jump", index: indexOf(this.state, screen, id) }); this.settle(); }

  /** The question's time runs out on the host's device. */
  timeUp(): void {
    if (this.state.timer.status !== "running") this.press({ type: "timerToggle" });
    this.press({ type: "tick", ms: this.state.timer.leftMs + 1 });
    this.settle();
  }

  /** The host's page is closed and opened again: the game as it was saved, the room taken back. */
  reload(options: Partial<SessionOptions> = this.options): void {
    const saved: unknown = JSON.parse(JSON.stringify(this.extension.saved.write(this.state)));
    this.detach();
    this.key = readHostKey(saved);
    [this.extension, this.session] = this.made(options);
    this.player = this.running(this.extension.saved.read(withOnline(this.state, undefined), saved));
    this.detach = this.session.attach(this.player);
  }

  /** "Play on with points by hand" on the lost room's banner. */
  playByHand(): void {
    this.session.act([{ type: "byHand" }]);
    this.settle();
  }

  /** Closes the host's side (its timers with it). */
  close(): void { this.detach(); }

  get state(): GameState { return this.player.getState(); }
  /** The screen on show: its kind and its question, if any. */
  get screen(): string {
    const screen = this.state.screens[this.state.index];
    return screen === undefined ? "" : [screen.screen, screen.questionId].filter((part) => part !== undefined).join(" ");
  }

  get online(): Online {
    const online = onlineOf(this.state);
    if (online === undefined) throw new Error("the game is not online");
    return online;
  }

  /** The team that the phone at a place plays; "" for none. */
  teamId(index: number): string {
    const seat = this.phone(index).model.seat;
    return Object.entries(this.online.seats).find(([, taken]) => taken === seat)?.[0] ?? "";
  }

  /** What the host's game counts for the phone at a place, by question: the text of each answer. */
  counted(index: number): Readonly<Record<string, string>> {
    const teamId = this.teamId(index);
    return Object.fromEntries(Object.entries(this.online.sheets[teamId]?.answers ?? {}).map(([q, given]) => [q, given.type === "open" ? given.text : JSON.stringify(given)]));
  }
}
