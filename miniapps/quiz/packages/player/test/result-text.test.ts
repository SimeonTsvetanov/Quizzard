// The shared result's layout (game/result-text.ts; Moni 2026-12-14): the quiz's name once in one heading line, medals
// for places 1–3 (shared by teams level on points), "4." from the fourth on, the tie's line under the standings, a
// closing line and the link alone on the last line. Plain emoji only: no joiner (U+200D), no flags.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatResult, placeLine, type ResultPlace } from "../src/game/result-text.ts";

const URL = "https://quizmage.com/";
const place = (rank: number, name: string, points: string): ResultPlace => ({ rank, name, points });

describe("a team's line", () => {
  it("places 1–3 get their medal, from the fourth on the place's number", () => {
    expect([1, 2, 3, 4, 12].map((rank) => placeLine(place(rank, "Owls", "2 points")))).toEqual([
      "🥇 Owls — 2 points", "🥈 Owls — 2 points", "🥉 Owls — 2 points", "4. Owls — 2 points", "12. Owls — 2 points",
    ]);
  });
});

describe("the result", () => {
  it("with teams: heading, blank, the standings, blank, the closing line, the link on its own last line", () => {
    const text = formatResult({ kind: "teams", heading: "„Тест“ — крайно класиране", places: [place(1, "Stichy", "2 точки"), place(2, "B1", "1 точка")], tie: null }, "Изиграно с Quizmage", URL);
    expect(text).toBe("🏆 „Тест“ — крайно класиране\n\n🥇 Stichy — 2 точки\n🥈 B1 — 1 точка\n\n🧙 Изиграно с Quizmage\nhttps://quizmage.com/");
  });
  it("teams level share the place and its medal; the tie's winner is said under the standings", () => {
    const places = [place(1, "Owls", "5 points"), place(1, "Foxes", "5 points"), place(3, "Bears", "2 points")];
    const named = formatResult({ kind: "teams", heading: "“Q” — final result", places, tie: { line: "Named the winner after a tie: Owls", isShootout: false } }, "Played with Quizmage", URL);
    expect(named.split("\n").slice(2, 6)).toEqual(["🥇 Owls — 5 points", "🥇 Foxes — 5 points", "🥉 Bears — 2 points", "👑 Named the winner after a tie: Owls"]);
    const shot = formatResult({ kind: "teams", heading: "“Q” — final result", places, tie: { line: "Owls win the tiebreak!", isShootout: true } }, "Played with Quizmage", URL);
    expect(shot).toContain("\n⚡ Owls win the tiebreak!\n\n🧙 ");
  });
  it("nobody scored: a friendly line instead of the standings", () => {
    expect(formatResult({ kind: "none", heading: "“Q” — final result", line: "Nobody scored this time" }, "Played with Quizmage", URL))
      .toBe("🏆 “Q” — final result\n\n😅 Nobody scored this time\n\n🧙 Played with Quizmage\nhttps://quizmage.com/");
  });
  it("alone: one proud line, then the closing line and the link", () => {
    expect(formatResult({ kind: "solo", line: "I scored 7 of 10 points in “Q”!" }, "Played with Quizmage", URL))
      .toBe("🎯 I scored 7 of 10 points in “Q”!\n\n🧙 Played with Quizmage\nhttps://quizmage.com/");
  });
  it("any standings: the heading once, every team whole on its own line, the link alone last, no joined emoji or flags", () => {
    const name = fc.string({ minLength: 1, maxLength: 40 }).filter((text) => !text.includes("\n") && text.trim() !== "");
    const places = fc.array(fc.record({ rank: fc.integer({ min: 1, max: 20 }), name, points: fc.constant("3 points") }), { minLength: 1, maxLength: 20 });
    fc.assert(fc.property(places, (list) => {
      const lines = formatResult({ kind: "teams", heading: "“Night” — final result", places: list, tie: null }, "Played with Quizmage", URL).split("\n");
      expect(lines.at(-1)).toBe(URL);
      expect(lines.filter((line) => line.includes("“Night”"))).toHaveLength(1);
      expect(lines.slice(2, 2 + list.length)).toEqual(list.map(placeLine));
      expect(lines.join("\n")).not.toMatch(/‍|[\u{1F1E6}-\u{1F1FF}]/u);
    }));
  });
});
