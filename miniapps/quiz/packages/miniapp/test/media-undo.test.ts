// Undo after a question lost its file (screens/editor-files.ts), on a question that waited for another one (agents
// media SPEC §4: "Undo brings both back").
import { type MediaEntry, type Question, editQuestion, setQuestionKind, withMedia } from "@simeonts/quizzard-quiz-core";
import { type WantedFile, clearWanted, setWanted } from "@simeonts/quizzard-quiz-core/wanted";
import { describe, expect, it, vi } from "vitest";
import { type FileSlot, type MediaLoss, offerKindUndo, offerMediaUndo } from "../src/screens/editor-files.ts";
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

describe("another kind picked for a question that waits for a file and has none yet", () => {
  /** A creator in the editor of a question that only waits: no clip of its own. */
  function onlyWaiting(): ReturnType<typeof waiting> & { readonly draw: ReturnType<typeof vi.fn> } {
    const made = waiting();
    const { fake, before } = made;
    const draw = vi.fn();
    const quiz = editQuestion(fake.app.current?.quiz ?? pubNight(fake.env), before.id, { media: null, answerMedia: null });
    Object.assign(fake.app, { draw, route: { screen: "editor", quiz: quiz.id, round: quiz.rounds[0]?.id, question: before.id } });
    fake.app.current = { quiz, media: [] };
    return { ...made, before: made.first(), draw };
  }

  it.each(["text", "picture", "video"])("%s: the wait is not lost for good — it is said, and Undo brings the kind and the wait back", async (kind) => {
    const { fake, before, first, draw } = onlyWaiting();
    expect(before).toMatchObject({ kind: "audio", wanted: ANTHEM });
    fake.app.change(setQuestionKind(fake.app.current?.quiz ?? pubNight(fake.env), before.id, kind, fake.env));
    expect(first().wanted).toBeUndefined();
    offerKindUndo(fake.app, before);
    await vi.waitFor(() => { expect(fake.toasts.at(-1)?.message).toBe("The question no longer waits for a file"); });
    fake.app.change(editQuestion(fake.app.current?.quiz ?? pubNight(fake.env), before.id, { prompt: "Edited since" }));
    fake.toasts.at(-1)?.undo?.();
    expect(first()).toEqual({ ...before, prompt: "Edited since" });
    expect(draw).toHaveBeenCalledOnce();
    expect(fake.toasts.at(-1)?.message).toBe("Undone");
  });

  it("Text and then Audio again: the first Undo is still there, and still brings the wait back", async () => {
    const { fake, before, first } = onlyWaiting();
    fake.app.change(setQuestionKind(fake.app.current?.quiz ?? pubNight(fake.env), before.id, "text", fake.env));
    offerKindUndo(fake.app, before);
    await vi.waitFor(() => { expect(fake.toasts).toHaveLength(1); });
    const text = first();
    fake.app.change(setQuestionKind(fake.app.current?.quiz ?? pubNight(fake.env), before.id, "audio", fake.env));
    offerKindUndo(fake.app, text);
    expect(fake.toasts).toHaveLength(1);
    fake.toasts.at(-1)?.undo?.();
    expect(first()).toEqual(before);
  });

  it("a file picked since is a later choice: Undo leaves it", async () => {
    const { fake, before, first } = onlyWaiting();
    fake.app.change(setQuestionKind(fake.app.current?.quiz ?? pubNight(fake.env), before.id, "picture", fake.env));
    offerKindUndo(fake.app, before);
    await vi.waitFor(() => { expect(fake.toasts).toHaveLength(1); });
    fake.app.change(editQuestion(fake.app.current?.quiz ?? pubNight(fake.env), before.id, { media: { id: "photo" } }));
    const chosen = first();
    fake.toasts.at(-1)?.undo?.();
    expect(first()).toBe(chosen);
    expect(fake.toasts).toHaveLength(1);
  });

  it("a kind that plays the same type keeps the wait, and a question that lost nothing is told nothing", async () => {
    const { fake, before, first } = onlyWaiting();
    offerKindUndo(fake.app, before);
    fake.app.change(editQuestion(fake.app.current?.quiz ?? pubNight(fake.env), before.id, { prompt: "Same kind" }));
    offerKindUndo(fake.app, before);
    const plain = clearOf(fake, before.id);
    fake.app.change(setQuestionKind(fake.app.current?.quiz ?? pubNight(fake.env), before.id, "text", fake.env));
    offerKindUndo(fake.app, plain);
    await Promise.resolve();
    expect(fake.toasts).toEqual([]);
    expect(first().kind).toBe("text");
  });

  it("a kind picked for a question with a clip: the clip's own Undo, as before", () => {
    const { fake, before, first } = waiting();
    fake.app.change(setQuestionKind(fake.app.current?.quiz ?? pubNight(fake.env), before.id, "text", fake.env));
    offerKindUndo(fake.app, before);
    expect(fake.toasts.at(-1)?.message).toBe("Audio removed");
    fake.toasts.at(-1)?.undo?.();
    expect(first()).toEqual(before);
  });
});

/** Stops the question's wait for its own file; the question as it is then. */
function clearOf(fake: FakeApp, questionId: string): Question {
  fake.app.change(clearWanted(fake.app.current?.quiz ?? pubNight(fake.env), questionId, "question"));
  const question = fake.app.current?.quiz.rounds[0]?.questions[0];
  if (!question) throw new Error("no question");
  return question;
}
