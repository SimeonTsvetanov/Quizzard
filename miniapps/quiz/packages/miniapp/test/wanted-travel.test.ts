// @vitest-environment jsdom
// Where a wanted file travels (agents media SPEC §4, PLAN fence 2): it stays in the saved quiz file, and never gets into
// the exported page, into what the player is given or into what the online host builds its room from.
import { EXPORT_DATA_MARK, type Quiz, editQuestion, extractEmbedded, readEmbeddedQuiz } from "@simeonts/quizzard-quiz-core";
import { setWanted, wantedFiles, withoutWanted } from "@simeonts/quizzard-quiz-core/wanted";
import type { PlayerOptions } from "@simeonts/quizzard-quiz-player";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildExport, estimateExport } from "../src/export/run.ts";
import type { OfferOptions } from "../src/play/online-offer.ts";
import { startPlay } from "../src/play/run.ts";
import { readQuizFile } from "../src/quizfile/read.ts";
import { buildQuizFile } from "../src/quizfile/write.ts";
import { fakeApp, pubNight } from "./agent-app.ts";

/** What the player and the online offer were started with. */
const { given } = vi.hoisted(() => ({ given: { players: [] as PlayerOptions[], offers: [] as OfferOptions[] } }));

vi.mock("@simeonts/quizzard-quiz-player", () => ({
  createPlayer: (options: PlayerOptions) => {
    given.players.push(options);
    return { destroy: () => undefined };
  },
  findAudienceWindow: () => undefined,
  openAudienceWindow: () => null,
}));
vi.mock("../src/play/online-offer.ts", () => ({
  onlineOffer: (options: OfferOptions) => {
    given.offers.push(options);
    return undefined;
  },
}));

const TEMPLATE = `<!doctype html><title>t</title>${EXPORT_DATA_MARK}<script>run()</script>`;

/** A quiz that waits for a file of a question and for one shown with an answer. */
function waitingQuiz(): Quiz {
  const { env } = fakeApp();
  const quiz = pubNight(env);
  const [first, second] = quiz.rounds[0]?.questions ?? [];
  const asked = setWanted(quiz, first?.id ?? "", "question", { type: "audio", what: "The secret anthem", free: { file: "File:Secret.ogg" } }, env);
  return editQuestion(setWanted(asked, second?.id ?? "", "answer", { type: "video", what: "A secret scene" }, env), second?.id ?? "", { note: "for the host" });
}

/** Any trace of a wanted file: its field, or the words in it. */
const TRACE = /wanted|secret/i;

beforeEach(() => {
  given.players.length = 0;
  given.offers.length = 0;
});

describe("a wanted file does not leave with the quiz", () => {
  it("the exported page has no trace of it, and its size is told without it", async () => {
    const quiz = waitingQuiz();
    const html = await (await buildExport(TEMPLATE, quiz, [], { blobOf: () => undefined })).text();
    expect(html).not.toMatch(TRACE);
    expect(readEmbeddedQuiz(extractEmbedded(html).quiz ?? "")?.quiz).toEqual(withoutWanted(quiz));
    expect(estimateExport(TEMPLATE.length, quiz, [])).toBe(estimateExport(TEMPLATE.length, withoutWanted(quiz), []));
  });

  it("the player and the online host are given the quiz without it", () => {
    const quiz = waitingQuiz();
    const { app } = fakeApp();
    Object.assign(app.context.shell, { setBusy: () => undefined });
    startPlay(app, quiz, [], document.createElement("div"), () => undefined);
    expect(given.players[0]?.file.quiz).toEqual(withoutWanted(quiz));
    expect(given.offers[0]?.quiz).toEqual(withoutWanted(quiz));
    for (const started of [given.players[0]?.file, given.offers[0]?.quiz]) expect(JSON.stringify(started)).not.toMatch(TRACE);
  });

  it("the saved quiz file keeps every one of them, so the quiz can be finished on another device", async () => {
    const quiz = waitingQuiz();
    const read = await readQuizFile(buildQuizFile(quiz, [], () => undefined, "quiz") ?? new Blob(), fakeApp().env.registries);
    if (!read.ok) throw new Error(read.reason);
    expect(read.stored.quiz).toEqual(quiz);
    expect(wantedFiles(read.stored.quiz).map((slot) => slot.wanted.what)).toEqual(["The secret anthem", "A secret scene"]);
  });
});
