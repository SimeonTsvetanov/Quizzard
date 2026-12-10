// Home's eager "How it works" picture in each language's page (build/first-step-picture.ts): read from the real
// app/index.html, so a change to the markup that the build no longer understands fails here.
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { app as config, type AppConfig } from "../../app.config.ts";
import { pointFirstStepPicture } from "./first-step-picture.ts";

const app: AppConfig = config;
const INDEX = readFileSync(new URL("../index.html", import.meta.url), "utf8");

/** The first step of Home as the build writes it for `lang` (the first language: as written). */
function firstStep(lang: string, html = INDEX): Element {
  const doc = new JSDOM(html).window.document;
  if (lang !== app.languages[0]) pointFirstStepPicture(doc, lang, app.languages[0] ?? "en");
  const step = doc.querySelector(".how-step");
  if (step === null) throw new Error("app/index.html has no .how-step");
  return step;
}

/** Each picture of a step: its classes but `how-shot`, its file, and whether it is lazy. */
function pictures(step: Element): string[] {
  return [...step.querySelectorAll("img")].map((img) => {
    const kind = [...img.classList].filter((name) => name !== "how-shot").join(" ");
    return `${kind} ${(img.getAttribute("src") ?? "").split("/").pop() ?? ""} ${img.getAttribute("loading") ?? "eager"}`;
  });
}

describe("the first step's eager picture", () => {
  it("is English on the first language's page: the light copy in the <img>, the dark one in the <source>", () => {
    const step = firstStep("en");
    expect(step.querySelector("picture source")?.getAttribute("media")).toBe("(prefers-color-scheme: dark)");
    expect(step.querySelector("picture source")?.getAttribute("srcset")).toBe("./how-it-works/make-dark.webp");
    expect(step.querySelector("picture img")?.getAttribute("fetchpriority")).toBe("high");
    expect(pictures(step)).toEqual([
      "how-shot--first how-shot--en make-light.webp eager",
      "how-shot--twin-light how-shot--en make-light.webp lazy",
      "how-shot--light how-shot--bg make-light-bg.webp lazy",
      "how-shot--light how-shot--de make-light-de.webp lazy",
      "how-shot--twin-dark how-shot--en make-dark.webp lazy",
      "how-shot--dark how-shot--bg make-dark-bg.webp lazy",
      "how-shot--dark how-shot--de make-dark-de.webp lazy",
    ]);
  });

  it.each(app.languages.slice(1))("is the language's own on its page (%s); the English copies become lazy ones again", (lang) => {
    const step = firstStep(lang);
    expect(step.querySelector("picture source")?.getAttribute("srcset")).toBe(`./how-it-works/make-dark-${lang}.webp`);
    const shown = pictures(step);
    expect(shown[0]).toBe(`how-shot--first how-shot--${lang} make-light-${lang}.webp eager`);
    expect(shown).toContain(`how-shot--twin-light how-shot--${lang} make-light-${lang}.webp lazy`);
    expect(shown).toContain(`how-shot--twin-dark how-shot--${lang} make-dark-${lang}.webp lazy`);
    expect(shown).toContain("how-shot--light how-shot--en make-light.webp lazy");
    expect(shown).toContain("how-shot--dark how-shot--en make-dark.webp lazy");
    expect(shown.filter((one) => one.endsWith(" eager"))).toHaveLength(1);
    expect(shown.filter((one) => one.includes("twin"))).toHaveLength(2);
  });

  it("is the only eager picture of Home: the other steps stay lazy", () => {
    const doc = new JSDOM(INDEX).window.document;
    const eager = [...doc.querySelectorAll(".how img")].filter((img) => img.getAttribute("loading") !== "lazy");
    expect(eager).toEqual([doc.querySelector(".how-shot--first")]);
  });

  it("leaves a page without the picture as it is, and refuses a step without the language's copies", () => {
    const plain = "<!doctype html><html><body><p>Home</p></body></html>";
    const doc = new JSDOM(plain).window.document;
    pointFirstStepPicture(doc, "bg", "en");
    expect([doc.body.childElementCount, doc.body.textContent]).toEqual([1, "Home"]);
    const withoutGerman = INDEX.replace(/<img class="how-shot how-shot--dark how-shot--de" src="\.\/how-it-works\/make-dark-de\.webp"[^>]*>/, "");
    expect(() => firstStep("de", withoutGerman)).toThrow(/LANGUAGE_PAGE.*de/);
  });
});
