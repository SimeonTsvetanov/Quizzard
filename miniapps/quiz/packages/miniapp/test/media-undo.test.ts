// Undo after a question lost its file (screens/editor-files.ts), on a question that waited for another one (agents
// media SPEC §4: "Undo brings both back").
import { type MediaEntry, type Question, editQuestion, setQuestionKind, withMedia } from "@simeonts/quizzard-quiz-core";
import { type WantedFile, setWanted } from "@simeonts/quizzard-quiz-core/wanted";
import { describe, expect, it } from "vitest";
import { type FileSlot, type MediaLoss, offerMediaUndo } from "../src/screens/editor-files.ts";
import { type FakeApp, fakeApp, pubNight } from "./agent-app.ts";

const OLD: MediaEntry = { id: "old", type: "audio", mime: "audio/mpeg", name: "old.mp3", bytes: 10, seconds: 3 };
const ANTHEM: WantedFile = { type: "audio", what: "The anthem of Bulgaria" };

/** A creator on a quiz whose first question plays a clip — its own, and one with its answer — and waits for a new one at both places. */
function waiting(): { readonly fake: FakeApp; readonly before: Question; readonly first: () => Question } {
  const fake = fakeApp();
  const quiz = pubNight(fake.env);
  const id = quiz.rounds[0]?.questions[0]?.id ?? "";
  const clips = editQuestion(setQuestionKind(quiz, id, "audio", fake.env), id, { media: { id: "old" }, answerMedia: { id: "old" } });
  const asked = setWanted(setWanted(clips, id, "question", ANTHEM, fake.env), id, "answer", ANTHEM, fake.env);
  fake.app.current = { quiz: asked, media: withMedia([], OLD) };
  const first = (): Question => {
    const question = fake.app.current?.quiz.rounds[0]?.questions[0];
    if (!question) throw new Error("no question");
    return question;
  };
  return { fake, before: first(), first };
}

describe("Undo gives back the file and what the question waited for", () => {
  it.each<[FileSlot, MediaLoss, { readonly media?: { readonly id: string } | null; readonly answerMedia?: { readonly id: string } | null }]>([
    ["question", "replaced", { media: { id: "new" } }],
    ["question", "removed", { media: null }],
    ["answer", "replaced", { answerMedia: { id: "new" } }],
    ["answer", "removed", { answerMedia: null }],
  ])("the %s's file %s", (slot, how, edit) => {
    const { fake, before, first } = waiting();
    fake.app.change(editQuestion(fake.app.current?.quiz ?? pubNight(fake.env), before.id, edit));
    offerMediaUndo(fake.app, before, OLD, how, slot);
    fake.toasts.at(-1)?.undo?.();
    expect(first()).toEqual(before);
  });

  it("after another kind was picked: the kind, its clip and what it waited for", () => {
    const { fake, before, first } = waiting();
    fake.app.change(setWanted(fake.app.current?.quiz ?? pubNight(fake.env), before.id, "question", { type: "video", what: "The film" }, fake.env));
    offerMediaUndo(fake.app, before, OLD, "removed");
    fake.toasts.at(-1)?.undo?.();
    expect(first()).toEqual(before);
  });
});
