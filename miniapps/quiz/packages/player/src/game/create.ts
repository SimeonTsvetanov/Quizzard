// Builds a game from a quiz: the list of screens (title, teams, every round's own screens from its
// round kind, the shootout of the tiebreak questions, the tie screen, podium) with what the reducer needs of each written next to it — so the
// state carries no reference to the quiz and stays plain data.
import { type MediaEntry, type PlayerScreen, type Question, type QuizFile, type Registry, type Round, type RoundKind, MAX_TEAMS, MIN_TEAMS, RESTING_PLAYBACK, SHOOTOUT_SCREENS, clamp, createRoundKinds, numberValue, shootoutPlaces, tiebreakOf } from "@simeonts/quizzard-quiz-core/play";
import { type Random, castTeams, drawHero, nextColour } from "./cast.ts";
import { type ScreenKind, screenKinds } from "./kinds.ts";
import type { SoloQuiz } from "./solo.ts";
import { PLAYER_SCREENS, type GameScreen, type GameState, type Team, freshTimer } from "./state.ts";
import { step } from "./step.ts";
import { heroTeamName } from "./team-names.ts";

/** What building a game needs besides the quiz; the defaults are the player's own registries. */
export interface GameSetup {
  /** The name a team has until the host types one when the teams get no heroes' names: "Team 1". */
  readonly teamName: (number: number) => string;
  /**
   * Random numbers in [0, 1) for the first teams' heroes (the host's window passes `Math.random`): given, the
   * teams get a random cast; left out, heroes in catalogue order (a player without heroes, tests). Drawn here,
   * once, also with the heroes off (H-15: switching them on shows this cast): the game that results is plain data.
   */
  readonly random?: Random | undefined;
  /**
   * The heroes on (the host's last choice on this device, H-15): the game has `heroes: true` and, with `random`, the
   * teams are named after their heroes ("Resident", "B2"). Left out or false = off, "Team 1" names.
   */
  readonly heroes?: boolean | undefined;
  readonly rounds?: Registry<RoundKind>;
  readonly kinds?: Registry<ScreenKind>;
}

const defaultRounds = createRoundKinds();

/** One of the player's own screens: no round, no timer, no reveal. */
function own(screen: string): GameScreen {
  return { screen, seconds: 0, steps: 0 };
}

/**
 * What a question's file is to the game: a clip when it has a length (audio, video), else a still.
 * @param entry - the file's description; `undefined` for a question without a file
 */
export function mediaOfScreen(entry: MediaEntry | undefined): Pick<GameScreen, "media" | "clipMs" | "zoom"> {
  if (!entry) return {};
  if (entry.seconds === undefined) return { media: "still", zoom: true };
  // A video can fill the stage like a picture; a sound has nothing to enlarge.
  const zoom = entry.type === "video" ? { zoom: true as const } : {};
  return entry.seconds > 0 ? { media: "clip", clipMs: Math.round(entry.seconds * 1000), ...zoom } : { media: "clip", ...zoom };
}

/** What placing a round's screens needs besides the place. */
interface Placing {
  readonly round: Round;
  readonly questions: ReadonlyMap<string, Question>;
  readonly media: ReadonlyMap<string, MediaEntry>;
  readonly rounds: Registry<RoundKind>;
  readonly kinds: Registry<ScreenKind>;
}

function placing(round: Round, media: ReadonlyMap<string, MediaEntry>, rounds: Registry<RoundKind>, kinds: Registry<ScreenKind>): Placing {
  return { round, questions: new Map(round.questions.map((question) => [question.id, question])), media, rounds, kinds };
}

/**
 * One place of a round as a screen: its timer, reveals and media from the screen kind's flags (`isQuestion`,
 * `isAnswer`, `noMedia`) — never from its name, so the shootout's screens get the same rules.
 */
function screenOf(place: PlayerScreen, { round, questions, media, rounds, kinds }: Placing): GameScreen {
  const kind = kinds.get(place.screen);
  const question = place.questionId === undefined ? undefined : questions.get(place.questionId);
  const isAnswer = kind?.isAnswer === true;
  // The answers of a round that plays them as one sequence stay a moment each, then the next comes; the last one stays.
  const stay = isAnswer && question !== round.questions.at(-1) ? (rounds.get(round.kind)?.answerSeconds ?? 0) : 0;
  const timed = question && kind?.seconds ? kind.seconds(round, question) : (kind?.roundSeconds?.(round) ?? 0);
  const seconds = stay > 0 ? stay : timed;
  // At the reveal the file kept for the answer — a picture or a clip (Moni 2026-11-26) — takes the place of the
  // question's own file. One whose file the quiz does not carry is passed over.
  const forAnswer = isAnswer && question?.answerMedia && media.has(question.answerMedia.id) ? question.answerMedia : undefined;
  const shown = kind?.noMedia === true ? undefined : (forAnswer ?? question?.media);
  const ofScreen = mediaOfScreen(shown ? media.get(shown.id) : undefined);
  // The clip leads where it is new to the room: with the question, or as the answer's own file.
  const leads = ofScreen.media === "clip" && (!isAnswer || shown === forAnswer);
  // Music belongs to the question's own screen, and never plays over a clip.
  const ownSong = kind?.isQuestion === true && ofScreen.media !== "clip" && question?.music && media.get(question.music.id)?.type === "audio" ? question.music.id : undefined;
  // A round's own timed screen (the pyramid's questions together) plays the first song its questions have.
  const song = ownSong ?? (kind?.roundSeconds ? round.questions.map((one) => one.music?.id).find((id) => id !== undefined && media.get(id)?.type === "audio") : undefined);
  return { ...place, seconds, steps: kind?.steps ?? 0, ...(kind?.upright ? { upright: true as const } : {}), ...ofScreen, ...(leads ? { clipFirst: true as const } : {}), ...(song === undefined ? {} : { music: song }), ...(kind?.isInterval ? { interval: true as const } : {}), ...(round.manualAdvance === true ? { manual: true as const } : {}), ...(stay > 0 ? { silent: true as const } : {}) };
}

/** A round's screens with their timer, reveals and media; a round without questions has nothing to play. */
function roundScreens(round: Round, media: ReadonlyMap<string, MediaEntry>, rounds: Registry<RoundKind>, kinds: Registry<ScreenKind>): readonly GameScreen[] {
  if (round.questions.length === 0) return [];
  const where = placing(round, media, rounds, kinds);
  return (rounds.get(round.kind)?.screens(round) ?? []).map((place) => screenOf(place, where));
}

/**
 * The shootout's screens (TIEBREAK-PLAN §5.1): the intro, then each played tiebreak question and its answer,
 * marked `shootout`; the answer of a closest-number question carries the right number as its `target`.
 * None without a tiebreak or without a question it can play.
 */
function shootoutScreens(file: QuizFile, media: ReadonlyMap<string, MediaEntry>, rounds: Registry<RoundKind>, kinds: Registry<ScreenKind>): readonly GameScreen[] {
  const tiebreak = tiebreakOf(file.quiz, rounds);
  if (tiebreak === undefined) return [];
  const where = placing(tiebreak, media, rounds, kinds);
  return shootoutPlaces(tiebreak).map((place) => {
    const question = place.questionId === undefined ? undefined : where.questions.get(place.questionId);
    const target = place.screen === SHOOTOUT_SCREENS.answer && question ? numberValue(question.answer) : null;
    return { ...screenOf(place, where), shootout: true as const, ...(target === null ? {} : { target }) };
  });
}

/**
 * The screens of a quiz in play order.
 * @param file - the quiz
 * @param rounds - the round kinds
 * @param kinds - the screen kinds
 */
export function buildScreens(file: QuizFile, rounds: Registry<RoundKind> = defaultRounds, kinds: Registry<ScreenKind> = screenKinds): readonly GameScreen[] {
  const media = new Map(file.media.map((entry) => [entry.id, entry]));
  return [
    own(PLAYER_SCREENS.title),
    own(PLAYER_SCREENS.teams),
    ...file.quiz.rounds.flatMap((round) => roundScreens(round, media, rounds, kinds)),
    ...shootoutScreens(file, media, rounds, kinds),
    own(PLAYER_SCREENS.tie),
    own(PLAYER_SCREENS.final),
  ];
}

/**
 * The first teams of a game. With `random` each gets a hero by {@link drawHero}, a distinct colour and — with
 * `heroNames` — its hero's name, else `teamName(i + 1)`; without `random` team i gets the i-th hero, colour i and
 * `teamName(i + 1)`.
 * @param count - how many; kept inside 1–12 (one = a solo game)
 * @param teamName - gives "Team 1"
 * @param random - random numbers for the cast; left out = no draw, no hero names
 * @param heroNames - name the drawn teams after their heroes (the heroes on); default true
 */
export function firstTeams(count: number, teamName: (number: number) => string, random?: Random, heroNames = true): readonly Team[] {
  const size = clamp(Math.round(count), MIN_TEAMS, MAX_TEAMS);
  const ids = Array.from({ length: size }, (_, index) => `t${String(index + 1)}`);
  if (random === undefined) return castTeams(ids.map((id, index) => ({ id, name: teamName(index + 1) })));
  return ids.reduce<Team[]>((teams, id, index) => {
    const hero = drawHero(teams, random);
    const name = heroNames ? heroTeamName(hero, teams.map((team) => team.name)) : teamName(index + 1);
    return [...teams, { id, name, hero, colour: nextColour(teams) }];
  }, []);
}

/**
 * A new game of a quiz, on its title screen.
 * @param file - the quiz
 * @param setup - the first teams' names, the random numbers of their heroes, the heroes on or off and, in tests, other registries
 */
export function createGame(file: QuizFile, setup: GameSetup): GameState {
  const isOn = setup.heroes === true;
  const teams = firstTeams(file.quiz.settings.teams, setup.teamName, setup.random, isOn);
  return {
    ...(isOn ? { heroes: true as const } : {}),
    screens: buildScreens(file, setup.rounds, setup.kinds),
    index: 0,
    step: 0,
    teams,
    nextTeam: teams.length + 1,
    scores: {},
    bonus: {},
    winner: null,
    auto: true,
    timer: freshTimer(0),
    media: RESTING_PLAYBACK,
    curtain: null,
  };
}

/**
 * The index of a round's first screen, for the jump menu.
 * @param state - the game
 * @param roundId - the round
 * @returns -1 when the round has no screens
 */
export function roundStart(state: GameState, roundId: string): number {
  return state.screens.findIndex((screen) => screen.roundId === roundId);
}

/**
 * A game moved to the first screen of a question or a round ("Play from here"); the same game when the id names neither.
 * Played alone, the questions the jump passes are final, as after any jump (S2).
 * @param state - the game
 * @param id - a question's or a round's id; left out = the game as it is
 * @param quiz - the quiz as the solo moves read it
 */
export function startAt(state: GameState, id: string | undefined, quiz?: SoloQuiz): GameState {
  if (id === undefined) return state;
  const byQuestion = state.screens.findIndex((screen) => screen.questionId === id);
  const index = byQuestion === -1 ? state.screens.findIndex((screen) => screen.roundId === id) : byQuestion;
  return index === -1 ? state : step(state, { type: "jump", index }, screenKinds, quiz);
}
