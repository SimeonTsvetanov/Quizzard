// The credits of a quiz's free files (agents media PLAN MD-14): what is listed of each — old files and new ones —, which
// addresses are handed on, and the format's new optional field.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type MediaCredit, creditsOf, licenceUrl, mediaCredit } from "../src/credits.ts";
import * as core from "../src/index.ts";
import wantedFixture from "./fixtures/v1/wanted.quiz.json" with { type: "json" };
import { sampleQuiz } from "./helpers.ts";

/** An address that runs a script; the linter knows the written one only as code. */
const SCRIPT_URL = ["javascript", "alert(1)//creativecommons.org/"].join(":");
const BY_SA = "https://creativecommons.org/licenses/by-sa/4.0/";
const picture = (fields: Partial<core.MediaEntry> = {}): core.MediaEntry => ({ id: "p", type: "image", mime: "image/jpeg", name: "Paris at night.jpg", bytes: 10, credit: "Jane Doe · CC BY-SA 4.0 · Wikimedia Commons", ...fields });
const sound = (fields: Partial<core.MediaEntry> = {}): core.MediaEntry => ({
  ...picture(), id: "s", type: "audio", mime: "audio/mpeg", name: "Mila Rodino.mp3", source: { name: "Mila Rodino.ogg", seconds: 185, from: 0, to: 20, commons: "File:Mila Rodino.ogg" }, ...fields,
});

/** A credit that must be there. */
function creditOf(entry: core.MediaEntry): MediaCredit {
  const credit = mediaCredit(entry);
  if (!credit) throw new Error("no credit");
  return credit;
}

describe("the credit of a file from Commons", () => {
  it("is its title, author, licence with its address, page and the part it was cut to", () => {
    expect(mediaCredit(sound({ attribution: { licenceUrl: BY_SA } }))).toEqual({
      title: "Mila Rodino", author: "Jane Doe", cut: { from: 0, to: 20 },
      facts: [{ text: "CC BY-SA 4.0", url: BY_SA }, { text: "Wikimedia Commons", url: "https://commons.wikimedia.org/wiki/File:Mila_Rodino.ogg" }],
    });
  });

  it("names the author in full where the line had to shorten it, and a picture by its title there", () => {
    const author = "The Very Long Institute of Everything, ".repeat(6).trim();
    const credit = creditOf(picture({ name: "x.webp", credit: `${author.slice(0, 90)}… · CC BY 2.0 · Wikimedia Commons`, attribution: { commons: "File:Tower_(1889)?.jpg", author } }));
    expect(credit).toMatchObject({ title: "Tower (1889)?", author });
    expect(credit.facts[1]?.url).toBe("https://commons.wikimedia.org/wiki/File:Tower_(1889)%3F.jpg");
  });

  it("of a file taken before 2026-12-25 says what is known: the title from the name, a Creative Commons address from the licence's", () => {
    expect(mediaCredit(picture())).toEqual({
      title: "Paris at night", author: "Jane Doe",
      facts: [{ text: "CC BY-SA 4.0", url: BY_SA }, { text: "Wikimedia Commons", url: "https://commons.wikimedia.org/wiki/File:Paris_at_night.jpg" }],
    });
    const licence = (name: string): unknown => creditOf(picture({ credit: `J · ${name} · Wikimedia Commons` })).facts[0];
    expect(licence("CC BY 2.5")).toEqual({ text: "CC BY 2.5", url: "https://creativecommons.org/licenses/by/2.5/" });
    expect(licence("CC0")).toEqual({ text: "CC0", url: "https://creativecommons.org/publicdomain/zero/1.0/" });
    for (const name of ["Public domain", "CC BY-SA 3.0 de", "GFDL"]) expect(licence(name)).toEqual({ text: name });
  });

  it("without an author has none; an author with a dot in the name stays whole", () => {
    expect(creditOf(picture({ credit: "Public domain · Wikimedia Commons" }))).toMatchObject({ title: "Paris at night", facts: [{ text: "Public domain" }, {}] });
    expect(creditOf(picture({ credit: "Public domain · Wikimedia Commons" })).author).toBeUndefined();
    expect(creditOf(picture({ credit: "A · B · CC0 · Wikimedia Commons" })).author).toBe("A · B");
  });

  it("tells a cut only of a clip that is a part", () => {
    expect(creditOf(sound({ source: { seconds: 10.03, from: 0, to: 10.03 } })).cut).toBeUndefined();
    expect(creditOf(sound({ source: { seconds: 60, from: 50, to: 60 } })).cut).toEqual({ from: 50, to: 60 });
  });

  it("leads nowhere for a title that names no file", () => {
    for (const commons of ["User:Jane", "", "File:", "https://evil.example/"]) expect(creditOf(picture({ attribution: { commons } })).facts.at(-1)).toEqual({ text: "Wikimedia Commons" });
  });
});

it("another source is credited with the line it stores; the person's own file with nothing", () => {
  const line = "Flag · public domain · FlagCDN (flagpedia.net)";
  expect(mediaCredit(picture({ credit: line }))).toEqual({ author: line, facts: [] });
  expect(mediaCredit({ id: "own", type: "image", mime: "image/png", name: "me.png", bytes: 1 })).toBeNull();
  expect(mediaCredit(picture({ credit: " " }))).toBeNull();
});

describe("the address of a licence", () => {
  it("is taken as https on a host that publishes licences", () => {
    for (const address of [BY_SA, "https://www.gnu.org/copyleft/fdl.html", "https://artlibre.org/licence/lal/en", "https://commons.wikimedia.org/wiki/Commons:GNU_FDL"]) expect(licenceUrl(address)).toBe(address);
  });

  it.each([
    undefined, "", "CC BY 4.0", "//creativecommons.org/licenses/by/4.0/", "http://creativecommons.org/licenses/by/4.0/", SCRIPT_URL, "data:text/html,creativecommons.org",
    "https://creativecommons.org.evil.example/", "https://evil.example/creativecommons.org", "https://creativecommons.org@evil.example/", "https://me:pw@creativecommons.org/", "https://creativecommons.org:8443/", "https://sub.creativecommons.org/", "https://creativecommons.org", "https://creativecommons.org\\@evil.example/", "https://creativecommons.org/a b", "https://creativecommons.org/a\n",
  ])("%s is not followed", (address) => {
    expect(licenceUrl(address)).toBeUndefined();
  });

  it("no text of a quiz file ever makes a link to another host, and nothing throws", () => {
    const text = fc.oneof(fc.string({ unit: "binary" }), fc.webUrl(), fc.constantFrom("File:\ud800.jpg", "File:../../x", "File:a?b#c%", SCRIPT_URL));
    const optional = fc.option(text, { nil: undefined });
    fc.assert(fc.property(text, text, optional, optional, optional, (credit, name, commons, author, url) => {
      const attribution = { ...(commons === undefined ? {} : { commons }), ...(author === undefined ? {} : { author }), ...(url === undefined ? {} : { licenceUrl: url }) };
      for (const line of [credit, `${credit} · Wikimedia Commons`]) {
        for (const { url: link } of mediaCredit(picture({ credit: line, name, attribution }))?.facts ?? []) {
          if (link === undefined) continue;
          // Everything up to the first "/": a user name, a port or a longer host would show here.
          expect(["creativecommons.org", "commons.wikimedia.org", "www.gnu.org", "artlibre.org", "opensource.org", "www.nationalarchives.gov.uk"]).toContain(/^https:\/\/([^/]*)\//.exec(link)?.[1]);
        }
      }
    }));
  });
});

describe("the credits of a quiz", () => {
  const quizOf = (ids: readonly string[]): core.Quiz => {
    const quiz = sampleQuiz([ids.length]);
    return { ...quiz, rounds: quiz.rounds.map((round) => ({ ...round, questions: round.questions.map((question, index) => ({ ...question, media: { id: ids[index] ?? "" } })) })) };
  };

  it("are those of the files it uses, in the quiz's order, the same words once", () => {
    const flag = "Flag · public domain · FlagCDN (flagpedia.net)";
    const media = [picture({ id: "unused", credit: "X · CC0 · Wikimedia Commons" }), picture({ id: "f1", credit: flag }), picture({ id: "f2", credit: flag, name: "flag-jp.png" }), picture(), sound(), { id: "own", type: "image", mime: "image/png", name: "me.png", bytes: 1 } as const];
    expect(creditsOf(quizOf(["s", "own", "p", "f1", "f2", "gone"]), media).map(({ title, author }) => title ?? author)).toEqual(["Mila Rodino", "Paris at night", flag]);
    expect(creditsOf(quizOf(["own"]), media)).toEqual([]);
  });
});

describe("the format, still version 1", () => {
  it("a file with and without the new field opens and is saved with the same bytes", () => {
    const attribution = { commons: "File:Paris.jpg", author: "Jane", licenceUrl: BY_SA, later: { kept: true } };
    const before = JSON.stringify(wantedFixture);
    const after = JSON.stringify({ ...wantedFixture, media: wantedFixture.media.map((entry) => ({ ...entry, attribution })) });
    for (const text of [before, after]) {
      const opened = core.open(JSON.parse(text));
      expect(opened.ok && JSON.stringify(opened.file)).toBe(text);
    }
    expect(core.QUIZ_VERSION).toBe(1);
  });

  it("any texts in it survive open and save", () => {
    fc.assert(fc.property(fc.record({ commons: fc.string(), author: fc.string(), licenceUrl: fc.string() }, { requiredKeys: [] }), (attribution) => {
      const file = { ...wantedFixture, media: [{ ...wantedFixture.media[0], attribution }] };
      const opened = core.open(file);
      expect(opened.ok && opened.file.media[0]?.attribution).toEqual(attribution);
    }));
  });
});
