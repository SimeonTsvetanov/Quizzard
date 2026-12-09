// @vitest-environment jsdom
// What's new reads the changelog's Markdown (layout review 2026-12-09: the 0.58.0 lines showed
// `[quizmage.com/de/](https://quizmage.com/de/)` raw): `**strong**` and `[text](https://…)` only, drawn with DOM calls.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import changelog from "../generated/changelog.json";
import { changelogLine, parseChangelogLine, type ChangelogSegment } from "./changelog-line.ts";

/** The scheme a link must never get, kept out of the literals (eslint no-script-url). */
const SCRIPT = "javascript";
const text = (value: string): { kind: "text"; text: string } => ({ kind: "text", text: value });
/** The words a segment list shows, links by their text. */
const shownText = (segments: readonly ChangelogSegment[]): string => segments.flatMap((one) => one.runs.map((run) => run.text)).join("");

describe("parseChangelogLine", () => {
  it("keeps a line without markup as one plain segment", () => {
    expect(parseChangelogLine("Numbers read the German way.")).toEqual([{ isStrong: false, runs: [text("Numbers read the German way.")] }]);
  });

  it("still makes what stands between ** strong", () => {
    expect(parseChangelogLine("**Play alone.** Keep one team.")).toEqual([
      { isStrong: true, runs: [text("Play alone.")] },
      { isStrong: false, runs: [text(" Keep one team.")] },
    ]);
  });

  it("reads a link inside a strong part, as the 0.58.0 line has it", () => {
    expect(parseChangelogLine("**In German: [quizmage.com/de/](https://quizmage.com/de/).** More.")).toEqual([
      { isStrong: true, runs: [text("In German: "), { kind: "link", text: "quizmage.com/de/", href: "https://quizmage.com/de/" }, text(".")] },
      { isStrong: false, runs: [text(" More.")] },
    ]);
  });

  it("reads several links in one line", () => {
    const [segment] = parseChangelogLine("[A](https://a.example/) and [B](https://b.example/x)");
    expect(segment?.runs).toEqual([
      { kind: "link", text: "A", href: "https://a.example/" },
      text(" and "),
      { kind: "link", text: "B", href: "https://b.example/x" },
    ]);
  });

  it.each([
    [`${SCRIPT}:`, `[tap](${SCRIPT}:alert(1))`],
    ["http:", "[old](http://quizmage.com/)"],
    ["data:", "[x](data:text/html,hi)"],
    ["a relative address", "[here](/de/)"],
    ["an empty text", "[](https://quizmage.com/)"],
    ["a space in the address", "[a](https://quizmage.com/a b)"],
    ["a round bracket in the address", "[a](https://en.wikipedia.org/wiki/Mercury_(planet))"],
    ["a missing bracket", "[a(https://quizmage.com/)"],
  ])("leaves %s as plain text", (_why, line) => {
    expect(parseChangelogLine(line)).toEqual([{ isStrong: false, runs: [text(line)] }]);
  });

  it("takes only the innermost [text](address) of odd brackets", () => {
    expect(parseChangelogLine("[a [b](https://b.example/)] [[c]](https://c.example/)")[0]?.runs).toEqual([
      text("[a "),
      { kind: "link", text: "b", href: "https://b.example/" },
      text("] [[c]](https://c.example/)"),
    ]);
  });

  it("makes the rest strong after an unclosed ** (as before links were read)", () => {
    expect(parseChangelogLine("a **b")).toEqual([
      { isStrong: false, runs: [text("a ")] },
      { isStrong: true, runs: [text("b")] },
    ]);
  });

  it("leaves no Markdown of the real changelog on show", () => {
    for (const line of changelog.flatMap((version) => version.items)) {
      const shown = shownText(parseChangelogLine(line));
      expect(shown, line).not.toMatch(/\]\(https:/);
      expect(shown, line).not.toContain("**");
    }
  });

  it("never throws; links are https only; without brackets the words are the line without **", () => {
    const piece = fc.constantFrom("**", "[", "]", "(", ")", "https://", `${SCRIPT}:`, "a", " ", "é", "/");
    fc.assert(
      fc.property(fc.array(fc.oneof(piece, fc.string()), { maxLength: 30 }).map((parts) => parts.join("")), (line) => {
        const segments = parseChangelogLine(line);
        for (const run of segments.flatMap((one) => one.runs)) {
          if (run.kind === "link") expect(new URL(run.href).protocol).toBe("https:");
        }
        expect(shownText(segments).length).toBeLessThanOrEqual(line.length);
        if (!line.includes("[")) expect(shownText(segments)).toBe(line.split("**").join(""));
      }),
    );
  });
});

describe("changelogLine", () => {
  it("draws links as anchors that open apart, and script addresses as text", () => {
    const item = changelogLine(`**New:** [quizmage.com/de/](https://quizmage.com/de/) and [x](${SCRIPT}:alert(1))`);
    const links = [...item.querySelectorAll("a")];
    expect(links.map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("rel"), a.getAttribute("target")])).toEqual([
      ["quizmage.com/de/", "https://quizmage.com/de/", "noopener", "_blank"],
    ]);
    expect(item.querySelector("strong")?.textContent).toBe("New:");
    expect(item.textContent).toBe(`New: quizmage.com/de/ and [x](${SCRIPT}:alert(1))`);
  });

  it("never parses the text as HTML", () => {
    const item = changelogLine("<img src=x onerror=alert(1)> [<b>x</b>](https://quizmage.com/)");
    expect(item.querySelector("img, b")).toBeNull();
    expect(item.querySelector("a")?.textContent).toBe("<b>x</b>");
  });
});
