// The invitation of a room (Moni 2026-12-27): exactly what is sent in the three languages, with a quiz's name and
// without, with heroes and without, a long name cut after a word — and when the room still takes a team that comes late.
import { MAX_SEATS } from "@simeonts/quizzard-quiz-online-core";
import type { GameState } from "@simeonts/quizzard-quiz-player";
import { describe, expect, it } from "vitest";
import { HOST_WORDS, INVITED_NAME_MAX, type Invitation, inviteText, onlineOf, takesLateTeam } from "../src/host/index.ts";
import { gameOf } from "./quiz.ts";
import { FILE } from "./two-questions.ts";
import { onTeamsScreen, tableOf } from "./walk.ts";

const LINK = "https://quizmage.com/join#482913";
const ROOM: Invitation = { quiz: "Кръчмарска вечер", joinUrl: LINK, pin: "482913", hasHeroes: true };

/** The first line of an English invitation to a quiz of this name. */
const firstLine = (quiz: string): string => inviteText(HOST_WORDS.en, { ...ROOM, quiz }).split("\n")[0] ?? "";

describe("the invitation's text", () => {
  it("in Bulgarian, with the quiz's name and the heroes", () => {
    expect(inviteText(HOST_WORDS.bg, ROOM)).toBe(`🧙 Включи се в „Кръчмарска вечер“!\nСъбери отбора, избери си герой и да видим кой знае най-много 😎\n👉 ${LINK}\nКод за влизане: 482 913`);
  });

  it("in English and in German, the name in the quotes of the language", () => {
    expect(inviteText(HOST_WORDS.en, { ...ROOM, quiz: "Pub night" })).toBe(`🧙 Join “Pub night”!\nGrab your team, pick a hero and let's see who knows the most 😎\n👉 ${LINK}\nRoom code: 482 913`);
    expect(inviteText(HOST_WORDS.de, { ...ROOM, quiz: "Kneipenabend" })).toBe(`🧙 Spiel mit bei „Kneipenabend“!\nSchnapp dir dein Team, such dir einen Helden aus und zeigt, was ihr wisst 😎\n👉 ${LINK}\nCode: 482 913`);
  });

  it("speaks of the quiz when it has no name", () => {
    const first = (["bg", "en", "de"] as const).map((lang) => inviteText(HOST_WORDS[lang], { ...ROOM, quiz: "  " }).split("\n")[0]);
    expect(first).toEqual(["🧙 Включи се в куиза!", "🧙 Join the quiz!", "🧙 Spiel mit beim Quiz!"]);
  });

  it("leaves the heroes out when the game has none", () => {
    const second = (["bg", "en", "de"] as const).map((lang) => inviteText(HOST_WORDS[lang], { ...ROOM, hasHeroes: false }).split("\n")[1]);
    expect(second).toEqual([
      "Събери отбора и да видим кой знае най-много 😎", "Grab your team and let's see who knows the most 😎", "Schnapp dir dein Team und zeigt, was ihr wisst 😎",
    ]);
  });

  it("has the address once, alone at the end of its line, so a chat app links all of it", () => {
    for (const words of Object.values(HOST_WORDS)) {
      const lines = inviteText(words, ROOM).split("\n");
      expect(lines.filter((line) => line.includes("quizmage.com"))).toEqual([`👉 ${LINK}`]);
    }
  });

  it("keeps a name of the full length and cuts a longer one after a word", () => {
    const full = "x".repeat(INVITED_NAME_MAX);
    expect(firstLine(full)).toBe(`🧙 Join “${full}”!`);
    expect(firstLine("The very long evening of pub questions about history, music, films and food")).toBe("🧙 Join “The very long evening of pub questions about history, music…”!");
    expect(firstLine(`${full}y`)).toBe(`🧙 Join “${full}…”!`);
  });

  it("puts a name of several lines on one, and never cuts an emoji in two", () => {
    expect(firstLine("Pub\n  night")).toBe("🧙 Join “Pub night”!");
    expect(firstLine("👩‍👩‍👧".repeat(INVITED_NAME_MAX + 5))).toBe(`🧙 Join “${"👩‍👩‍👧".repeat(INVITED_NAME_MAX)}…”!`);
  });

  it("puts a name with a placeholder or a $ in as it is typed", () => {
    expect(firstLine("$& {pin}")).toBe("🧙 Join “$& {pin}”!");
  });
});

describe("a team that comes late", () => {
  const table = tableOf(FILE);
  /** A room with so many teams, started unless it stays in the lobby. */
  const room = (teams: number, start: boolean): GameState => {
    let game = table.apply(onTeamsScreen(table, gameOf(FILE, 2)), { type: "opened", pin: "482913", joinUrl: LINK, lang: "en" });
    for (let seat = 1; seat <= teams; seat += 1) game = table.apply(game, { type: "seat", seat, name: `Team ${String(seat)}`, hero: "wizard", state: "in" });
    return start ? table.move(game, { type: "next" }) : game;
  };

  it("is taken once the game has started, not in the lobby (it has its own way in) nor by a game that is not online", () => {
    expect(onlineOf(room(2, true))?.phase).toBe("play");
    expect([takesLateTeam(room(2, true)), takesLateTeam(room(2, false)), takesLateTeam(gameOf(FILE, 2))]).toEqual([true, false, false]);
  });

  it("is not taken by a full room, nor on the podium, where the room has ended", () => {
    expect(takesLateTeam(room(MAX_SEATS, true))).toBe(false);
    const game = room(2, true);
    expect(takesLateTeam({ ...game, index: game.screens.findIndex((screen) => screen.screen === "final") })).toBe(false);
  });
});
