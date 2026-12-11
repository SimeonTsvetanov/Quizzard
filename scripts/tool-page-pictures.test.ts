// The picture rule of the tool pages (scripts/tool-page-pictures.ts, SEO pass S-02): each language shows its own
// picture, every theme of it exists, and two languages of one tool never share a file unless the app has one language.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { app, type AppConfig, type AppLang } from "../app.config.ts";
import { PICTURE_THEMES, checkPictureFilesExist, checkPicturesOfTool, pictureLanguage, toolPagePictureFiles, type PicturePage } from "./tool-page-pictures.ts";
import { ToolPageError, checkToolPages, parseToolPage } from "./tool-pages.ts";

const ROOT = join(import.meta.dirname, "..");
/** The first language (docs screenshots) and the second (the first with pictures of its own). */
const [FIRST, SECOND]: readonly [AppLang, AppLang] = [app.languages[0], app.languages[1]];

/** quiz-maker's page in `lang` with `picture`. */
const pageOf = (lang: AppLang, picture: string): PicturePage => ({ slug: "quiz-maker", lang, picture });
/** quiz-maker in every language, each with its own picture: the docs screenshot first, then `stage-<lang>`. */
const ownPictures = (): PicturePage[] => app.languages.map((lang) => pageOf(lang, lang === FIRST ? "play-a-quiz/stage" : `stage-${lang}`));
/** The error code a call throws, or undefined. */
const codeOf = (run: () => unknown): string | undefined => {
  try {
    run();
  } catch (error: unknown) {
    return error instanceof ToolPageError ? error.code : "OTHER";
  }
  return undefined;
};

describe("a picture's files", () => {
  it("are the docs screenshot for the first language and a language WebP, named like Home's, for the others", () => {
    expect(toolPagePictureFiles(pageOf("en", "play-a-quiz/stage"), app)).toEqual({
      light: { source: "docs/images/play-a-quiz/stage-light.png", output: "quiz-maker/stage-light.webp" },
      dark: { source: "docs/images/play-a-quiz/stage-dark.png", output: "quiz-maker/stage-dark.webp" },
    });
    expect(toolPagePictureFiles({ slug: "team-generator", picture: "teams-result-bg" }, app)).toEqual({
      light: { source: "content/pages/pictures/teams-result-light-bg.webp", output: "team-generator/teams-result-light-bg.webp" },
      dark: { source: "content/pages/pictures/teams-result-dark-bg.webp", output: "team-generator/teams-result-dark-bg.webp" },
    });
  });

  it("know a picture's language only by the code of a language on show, never the first's", () => {
    expect(pictureLanguage("stage-de", app)).toBe("de");
    expect(pictureLanguage("stage-en", app)).toBeUndefined();
    expect(pictureLanguage("stage-de", { ...app, languages: ["en", "bg"] })).toBeUndefined();
  });

  it("never throw, stay in the tool's folder and differ by theme, for any picture name (property)", () => {
    const name = fc.stringMatching(/^[a-z0-9-]{1,30}(?:\/[a-z0-9-]{1,20})?$/);
    fc.assert(fc.property(name, fc.constantFrom(...app.languages, ""), (picture, ending) => {
      const files = toolPagePictureFiles({ slug: "quiz-maker", picture: ending === "" ? picture : `${picture}-${ending}` }, app);
      expect(files.light.output.startsWith("quiz-maker/")).toBe(true);
      expect(files.light.output.endsWith(".webp") && files.dark.output.endsWith(".webp")).toBe(true);
      expect(files.light.source).not.toBe(files.dark.source);
      expect(files.light.output).not.toBe(files.dark.output);
    }));
  });
});

describe("the pictures of one tool across languages", () => {
  it("pass when each language shows its own", () => {
    expect(() => { checkPicturesOfTool(ownPictures(), app); }).not.toThrow();
  });

  it("refuse a file two languages share: the old rule's one picture for all", () => {
    const shared = app.languages.map((lang) => pageOf(lang, "play-a-quiz/stage"));
    expect(codeOf(() => { checkPicturesOfTool(shared, app); })).toBe("TOOL_PAGE_LANGUAGES");
    expect(() => { checkPicturesOfTool(shared, app); }).toThrow(/quiz-maker\.bg\.md: picture "play-a-quiz\/stage" is the picture of quiz-maker\.en\.md/);
    // Not only the first language's: any two languages that name one file.
    const twoShare = ownPictures().map((p) => (p.lang === FIRST || p.lang === SECOND ? pageOf(p.lang, "home") : p));
    expect(() => { checkPicturesOfTool(twoShare, app); }).toThrow(new RegExp(`quiz-maker\\.${SECOND}\\.md: picture "home" is the picture of quiz-maker\\.${FIRST}\\.md`));
  });

  it("refuse two pictures that would be written to one file (G-10): a/stage and b/stage are both stage-light.webp", () => {
    const paths: Partial<Record<string, string>> = { [FIRST]: "a/stage", [SECOND]: "b/stage" };
    const clash = ownPictures().map((p) => pageOf(p.lang, paths[p.lang] ?? p.picture));
    expect(toolPagePictureFiles(pageOf(FIRST, "a/stage"), app).light.output).toBe(toolPagePictureFiles(pageOf(SECOND, "b/stage"), app).light.output);
    expect(codeOf(() => { checkPicturesOfTool(clash, app); })).toBe("TOOL_PAGE_LANGUAGES");
    expect(() => { checkPicturesOfTool(clash, app); }).toThrow(new RegExp(`quiz-maker\\.${SECOND}\\.md: picture "b/stage" would be written to quiz-maker/stage-light\\.webp, as the picture of quiz-maker\\.${FIRST}\\.md`));
  });

  it("refuse another language's picture on a page", () => {
    const swapped = ownPictures().map((p) => (p.lang === "de" ? pageOf("de", "stage-bg") : p));
    expect(() => { checkPicturesOfTool(swapped, app); }).toThrow(/quiz-maker\.de\.md: picture "stage-bg" is the bg picture/);
    expect(() => { checkPicturesOfTool([pageOf("en", "stage-de")], app); }).toThrow(/is the de picture/);
  });

  it("let one picture serve all when the app has one language", () => {
    const single: AppConfig = { ...app, languages: [FIRST] };
    expect(() => { checkPicturesOfTool([pageOf(FIRST, "play-a-quiz/stage")], single); }).not.toThrow();
  });

  it("are part of the check of the pages as a set", () => {
    const file = readFileSync(join(ROOT, "content/pages/quiz-maker.en.md"), "utf8");
    const real = app.languages.map((lang) => parseToolPage(`quiz-maker.${lang}.md`, file, app));
    expect(() => { checkToolPages(real, app); }).toThrow(/is the picture of quiz-maker\.en\.md/);
  });
});

describe("the picture files", () => {
  it("pass when every theme is there, and name the first missing one", () => {
    expect(() => { checkPictureFilesExist(ownPictures(), app, () => true); }).not.toThrow();
    const missing = (path: string): boolean => path !== "content/pages/pictures/stage-dark-de.webp";
    expect(() => { checkPictureFilesExist(ownPictures(), app, missing); }).toThrow(/quiz-maker\.de\.md: its picture content\/pages\/pictures\/stage-dark-de\.webp is missing/);
    expect(codeOf(() => { checkPictureFilesExist(ownPictures(), app, () => false); })).toBe("TOOL_PAGE_LANGUAGES");
  });

  it("of the real pages: every language its own picture, in every theme, on disk", () => {
    const pages = app.toolPages.flatMap(({ slug }) => app.languages.map((lang) => parseToolPage(`${slug}.${lang}.md`, readFileSync(join(ROOT, `content/pages/${slug}.${lang}.md`), "utf8"), app)));
    expect(() => { checkToolPages(pages, app); }).not.toThrow();
    expect(() => { checkPictureFilesExist(pages, app, (path) => existsSync(join(ROOT, path))); }).not.toThrow();
    for (const page of pages) {
      expect(pictureLanguage(page.picture, app) ?? FIRST, `${page.slug}.${page.lang}.md`).toBe(page.lang);
      for (const theme of PICTURE_THEMES) expect(toolPagePictureFiles(page, app)[theme].output).toMatch(page.lang === FIRST ? new RegExp(`-${theme}\\.webp$`) : new RegExp(`-${theme}-${page.lang}\\.webp$`));
    }
  });
});
