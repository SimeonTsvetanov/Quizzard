// The relay's sentences name the app's parts as the app does (the creator's `meta.name` and `i18n/agent.ts`): the tool
// is "Quizzes", its button "Connect an assistant", the answer to a sign-in "Let it in". And a device that can take a
// new quiz while the app is closed hears that first.
import { describe, expect, it } from "vitest";
import * as words from "../src/words.ts";

/** Every sentence the relay can say to an assistant, the ones with numbers in them filled in. */
const SENTENCES: readonly string[] = [
  words.NOT_OPEN, words.closed(0), words.closed(2), words.closed(1, true), words.saved(1, 2, ""), words.saved(1, 2, "", { free: 1, own: 2 }), words.tooManyClips(21), words.CLIPS_NEED_NEWER, words.INBOX_FULL, words.INBOX_DEVICE_FULL, words.tooManyPictures(30), words.NEEDS_OPEN,
  words.closedList(0), words.closedList(1), words.open(["get_guide"]), words.waiting(), words.waiting(true), words.waiting(false), words.TIMEOUT, ...Object.values(words.LIMITS),
  words.BAD_INPUT, words.INSTRUCTIONS, words.STATUS_DESCRIPTION, words.USER_TEXT_NOTE,
];

describe("the relay's sentences", () => {
  it("send the person to Quizzes, the tool's name in the app, never to a \"Quiz creator\" the app does not show", () => {
    expect(SENTENCES.filter((sentence) => /→ Quiz creator|Quiz creator →|\(quizmage\.com → Quiz creator/.test(sentence))).toEqual([]);
    for (const sentence of [words.NOT_OPEN, words.closed(0), words.saved(1, 1, ""), words.INBOX_FULL, words.INBOX_DEVICE_FULL, words.NEEDS_OPEN, words.closedList(0), words.waiting(false)]) expect(sentence).toContain("quizmage.com → Quizzes");
    expect(words.waiting(false)).toContain("quizmage.com → Quizzes → Connect an assistant");
    expect(words.waiting(true)).toContain("\"Let it in\"");
    expect(words.CLIPS_NEED_NEWER).toContain("quizmage.com → Quizzes");
  });

  it("a device that takes a new quiz while closed hears that before anything it has to open the app for", () => {
    for (const sentence of [words.closed(0), words.closedList(0), words.closedList(3)]) {
      const made = sentence.indexOf("create_quiz");
      const open = sentence.indexOf("quizmage.com → Quizzes");
      expect(made).toBeGreaterThan(-1);
      expect(made, sentence).toBeLessThan(open);
    }
    expect(words.closedList(0)).toMatch(/^Quizmage is not open on the connected device, but a NEW quiz can be made right now with create_quiz/);
    expect(words.closedList(2)).toContain("2 new quizzes are waiting");
    expect(words.closedList(0)).toContain("cannot be listed while it is closed");
  });

  it("audio and video are named only for an app that takes them, and only what a quiz has is counted", () => {
    for (const sentence of [words.closed(0), words.saved(1, 2, ""), words.NEEDS_OPEN, words.INSTRUCTIONS, words.STATUS_DESCRIPTION]) expect(sentence).not.toMatch(/audio|video|sound/);
    expect(words.closed(0, true)).toContain("pictures by name work, and so do `audio` and `video`, with at most 20 free sounds");
    expect(words.saved(1, 2, "", { free: 2, own: 0 })).not.toContain("Add files");
    expect(words.saved(1, 2, "", { free: 0, own: 1 })).not.toContain("Wikimedia");
  });

  it("a device that cannot is only told to open Quizzes: nothing there promises a quiz", () => {
    expect(words.NOT_OPEN).not.toContain("create_quiz");
  });
});
