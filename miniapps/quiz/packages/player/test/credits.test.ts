// @vitest-environment jsdom
// The credits in the player (agents media PLAN MD-14): the menu has them only for a quiz with a free file, and the list
// is text and checked links whatever a stranger wrote into it.
import type { MediaEntry } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it, vi } from "vitest";
import { creditsList } from "../src/credits/index.ts";
import { createEnv } from "../src/env.ts";
import { MENU_LANGUAGES } from "../src/hero-types.ts";
import type { Commands } from "../src/ui/commands.ts";
import { menuContent } from "../src/ui/menu.ts";
import type { OpenDialog } from "../src/views/context.ts";
import { newGame, quizFile } from "./helpers.ts";

const commands: Commands = { dispatch: () => undefined, openMenu: () => undefined, openScores: () => undefined, toggleFullscreen: () => undefined, toggleAudience: () => undefined, exit: null };
const PARIS: MediaEntry = { id: "p", type: "image", mime: "image/jpeg", name: "Paris.jpg", bytes: 10, credit: "Jane Doe · CC BY-SA 4.0 · Wikimedia Commons" };

/** The menu of a quiz whose first question shows a file; `opened` hears of every dialog. */
function menuOf(entry: MediaEntry, opened: OpenDialog = () => undefined): HTMLElement {
  const file = quizFile([1]);
  const rounds = file.quiz.rounds.map((round) => ({ ...round, questions: round.questions.map((question) => ({ ...question, media: { id: entry.id } })) }));
  const env = createEnv({ file: { ...file, quiz: { ...file.quiz, rounds }, media: [entry] }, dispatch: commands.dispatch, openDialog: opened });
  const menu = document.createElement("div");
  menu.append(...menuContent({ env, state: newGame(), commands, isPresenting: false, close: () => undefined }));
  return menu;
}

describe("the menu", () => {
  it("opens the credits of a quiz with a free file as a dialog", () => {
    const opened = vi.fn<OpenDialog>();
    const button = menuOf(PARIS, opened).querySelector<HTMLButtonElement>('[data-menu="credits"]');
    expect(button?.textContent).toBe("Credits");
    button?.click();
    expect(opened.mock.calls[0]?.slice(0, 2)).toEqual(["credits", "Credits"]);
    const { content } = opened.mock.calls[0]?.[2](() => undefined) ?? { content: [] };
    expect(content.map((part) => part.textContent)).toEqual(["The free pictures and sounds in this quiz, who made them and under which licence.", "“Paris” by Jane DoeCC BY-SA 4.0 · Wikimedia Commons"]);
  });

  it("has no credits for a quiz whose files are the person's own", () => {
    const own: MediaEntry = { id: "p", type: "image", mime: "image/jpeg", name: "me.jpg", bytes: 10 };
    expect(menuOf(own).querySelector('[data-menu="credits"]')).toBeNull();
  });
});

describe("the list", () => {
  it("says the part a clip was cut to, in the quiz's language", () => {
    const credit = { title: "Mila Rodino", author: "Jane", facts: [{ text: "CC0" }], cut: { from: 0, to: 20.4 } };
    expect(MENU_LANGUAGES.map((lang) => creditsList([credit], lang, "x").textContent)).toEqual([
      "“Mila Rodino” by JaneCC0cut to 0:00–0:20", "„Mila Rodino“ от JaneCC0изрязано 0:00–0:20", "„Mila Rodino“ von JaneCC0zugeschnitten auf 0:00–0:20",
    ]);
  });

  it("puts a stranger's words in as text, and opens a link apart from the game", () => {
    const list = creditsList([{ title: "<img src=x onerror=alert(1)>", author: "\u202eevil<b>", facts: [{ text: "<i>CC", url: "https://creativecommons.org/licenses/by/4.0/" }, { text: "source" }] }], "en", "x");
    expect(list.querySelector("img, b, i, script")).toBeNull();
    expect([...list.querySelectorAll("bdi")].map((part) => part.textContent)).toEqual(["<img src=x onerror=alert(1)>", "\u202eevil<b>", "<i>CC", "source"]);
    const links = [...list.querySelectorAll("a")];
    expect(links.map(({ href, target, rel }) => ({ href, target, rel }))).toEqual([{ href: "https://creativecommons.org/licenses/by/4.0/", target: "_blank", rel: "noopener noreferrer" }]);
  });

  it("without a link takes the focus itself, so the keyboard can scroll it", () => {
    expect(creditsList([{ author: "Song · Band · CC0 · Free Music Archive", facts: [] }], "en", "x").tabIndex).toBe(0);
    expect(creditsList([{ facts: [{ text: "x", url: "https://creativecommons.org/" }] }], "en", "x").hasAttribute("tabindex")).toBe(false);
  });
});
