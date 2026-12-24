// The fake creator (agent-app.ts) for the tests of the clips that come in by themselves or for an assistant (wanted/queue.ts,
// shelf.ts, agent/media.ts): with a host element and a draw to count, and the quiz's files in memory — the fake database
// cannot hold jsdom's Blobs.
import { type Quiz, addQuestion } from "@simeonts/quizzard-quiz-core";
import { type WantedFile, setWanted } from "@simeonts/quizzard-quiz-core/wanted";
import { vi } from "vitest";
import { type FakeApp, fakeApp, pubNight } from "./agent-app.ts";
import { clipFile } from "./clip-files.ts";
import { type HostAnswer, commonsApi, wikimedia } from "./wikimedia.ts";

/** A fake creator whose files are in memory. */
export interface ClipsApp {
  readonly fake: FakeApp;
  /** The stored files, by quiz and id: "quiz/file". */
  readonly files: Map<string, Blob>;
  /** How many times the screen was drawn. */
  readonly draws: () => number;
}

/** Makes one. */
export function clipsApp(): ClipsApp {
  const fake = fakeApp();
  const files = new Map<string, Blob>();
  let draws = 0;
  const host = document.createElement("div");
  document.body.replaceChildren(host);
  Object.assign(fake.app, { host, view: { hasAskedToKeep: true }, draw: () => { draws += 1; } });
  const { store } = fake;
  vi.spyOn(store, "putMedia").mockImplementation((quizId, id, blob) => {
    files.set(`${quizId}/${id}`, blob);
    return Promise.resolve();
  });
  vi.spyOn(store, "deleteMedia").mockImplementation((quizId, ids) => {
    for (const id of ids) files.delete(`${quizId}/${id}`);
    return Promise.resolve();
  });
  vi.spyOn(store, "media").mockImplementation((quizId) => Promise.resolve(new Map([...files].flatMap(([key, blob]) => (key.startsWith(`${quizId}/`) ? [[key.slice(quizId.length + 1), blob] as const] : [])))));
  return { fake, files, draws: () => draws };
}

/** The ids of a quiz's questions, in play order. */
export const questionIds = (quiz: Quiz): string[] => quiz.rounds.flatMap((round) => round.questions.map((question) => question.id));

/** A quiz whose questions wait for these files, one each; stored, not open. */
export async function waitingQuiz({ fake }: ClipsApp, wanted: readonly WantedFile[]): Promise<Quiz> {
  let quiz = pubNight(fake.env);
  while (questionIds(quiz).length < wanted.length) quiz = addQuestion(quiz, quiz.rounds[0]?.id ?? "", {}, fake.env);
  const ids = questionIds(quiz);
  for (const [index, file] of wanted.entries()) quiz = setWanted(quiz, ids[index] ?? "", "question", file, fake.env);
  return fake.store.put(quiz, []);
}

/** A free clip of Commons, wanted. */
export const free = (title: string, more: Partial<WantedFile> = {}): WantedFile => ({ type: "audio", what: `The sound ${title}`, free: { file: `File:${title}` }, ...more });

/** Ten seconds of MP3. */
export const tenSeconds = (): File => clipFile("ten-seconds.mp3", "audio/mpeg");

/** Commons with these files, each an MP3 of ten seconds; `more` answers for a host instead. */
export async function commonsWith(files: Readonly<Record<string, object>>, more: Readonly<Record<string, HostAnswer>> = {}): Promise<ReturnType<typeof wikimedia>> {
  const body = new Uint8Array(await tenSeconds().arrayBuffer());
  return wikimedia({ "commons.wikimedia.org": commonsApi(files), "upload.wikimedia.org": () => new Response(body, { headers: { "content-type": "audio/mpeg", "content-length": String(body.length) } }), ...more });
}
