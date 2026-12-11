// Where a tool page's picture comes from and where the generator writes it (docs/languages/SPEC.md §2.3; SEO pass S-02).
// The first language's picture is a docs screenshot (docs/images/<picture>-<theme>.png, made by `pnpm docs:images`);
// every other language's is the same screen in that language, a WebP of content/pages/pictures/ named like Home's
// "How it works" pictures (`<name>-<theme>-<lang>.webp`, tests/docs/tool-page-pictures.spec.ts). Pure: generate.ts
// reads, writes and passes the file check in.
import type { AppConfig, AppLang } from "../app.config.ts";
import { ToolPageError } from "./tool-page-fields.ts";

/** The themes every picture has: the page shows the one of the device's colour scheme. */
export const PICTURE_THEMES = ["light", "dark"] as const;

/** A picture's theme. */
export type PictureTheme = (typeof PICTURE_THEMES)[number];

/**
 * The WebP the pages serve: at most this wide, at this quality. The generator encodes the docs PNGs with it, and the
 * language pictures are written with it, so a page's picture weighs about the same in every language.
 */
export const TOOL_PAGE_WEBP = { maxWidth: 1280, quality: 80 } as const;

/** The folder of the language pictures, from the repo root (committed: the build does not run a browser). */
export const LANGUAGE_PICTURES_DIR = "content/pages/pictures";

/** What the picture rule reads of a tool page (scripts/tool-pages.ts `ToolPage`). */
export interface PicturePage {
  readonly slug: string;
  readonly lang: AppLang;
  readonly picture: string;
}

/** One variant of a picture: its source (from the repo root) and the file the generator writes (below app/public/). */
export interface ToolPagePictureFile {
  readonly source: string;
  readonly output: string;
}

/**
 * Returns the language a picture is of: the code its name ends in (`stage-bg` → "bg"), for every language on show but
 * the first; `undefined` for a docs screenshot (the first language's).
 */
export function pictureLanguage(picture: string, app: AppConfig): AppLang | undefined {
  return app.languages.slice(1).find((lang) => picture.endsWith(`-${lang}`));
}

/**
 * Returns the source and the output of each theme of a page's picture. The output sits in the first language's page
 * folder, the language last as on Home: `quiz-maker/stage-light.webp`, `quiz-maker/stage-light-bg.webp`.
 */
export function toolPagePictureFiles(page: Pick<PicturePage, "slug" | "picture">, app: AppConfig): Readonly<Record<PictureTheme, ToolPagePictureFile>> {
  const lang = pictureLanguage(page.picture, app);
  const path = lang === undefined ? page.picture : page.picture.slice(0, -(lang.length + 1));
  const name = path.slice(path.lastIndexOf("/") + 1);
  const ending = lang === undefined ? "" : `-${lang}`;
  const file = (theme: PictureTheme): ToolPagePictureFile => ({
    source: lang === undefined ? `docs/images/${path}-${theme}.png` : `${LANGUAGE_PICTURES_DIR}/${path}-${theme}${ending}.webp`,
    output: `${page.slug}/${name}-${theme}${ending}.webp`,
  });
  return { light: file("light"), dark: file("dark") };
}

/**
 * Checks the pictures of one tool's pages (one per language): a picture named for a language is on that language's
 * page, and no two languages share a source or an output file — unless the app has one language.
 * @throws {@link ToolPageError} `TOOL_PAGE_LANGUAGES` naming the file and the picture
 */
export function checkPicturesOfTool(versions: readonly PicturePage[], app: AppConfig): void {
  for (const page of versions) {
    const lang = pictureLanguage(page.picture, app);
    if (lang !== undefined && lang !== page.lang) throw new ToolPageError("TOOL_PAGE_LANGUAGES", `${page.slug}.${page.lang}.md: picture "${page.picture}" is the ${lang} picture; a ${page.lang} page shows its own.`);
  }
  if (app.languages.length < 2) return;
  for (const [index, page] of versions.entries()) {
    const files = toolPagePictureFiles(page, app).light;
    const twin = versions.slice(index + 1).find((other) => toolPagePictureFiles(other, app).light.source === files.source);
    if (twin !== undefined) throw new ToolPageError("TOOL_PAGE_LANGUAGES", `${page.slug}.${twin.lang}.md: picture "${twin.picture}" is the picture of ${page.slug}.${page.lang}.md; each language shows its own (name it ${page.picture}-${twin.lang}, made by pnpm docs:images).`);
    // Two sources can still write one file (the output keeps only the last part of the path): one would hide the other.
    const clash = versions.slice(index + 1).find((other) => toolPagePictureFiles(other, app).light.output === files.output);
    if (clash !== undefined) throw new ToolPageError("TOOL_PAGE_LANGUAGES", `${page.slug}.${clash.lang}.md: picture "${clash.picture}" would be written to ${files.output}, as the picture of ${page.slug}.${page.lang}.md; each language shows its own (name it ${page.picture}-${clash.lang}).`);
  }
}

/**
 * Returns the files of a page's picture that are not there, from the repo root, in theme order.
 * @param exists - tells whether a file (from the repo root) is there
 */
export function missingPictureFiles(page: PicturePage, app: AppConfig, exists: (path: string) => boolean): string[] {
  return PICTURE_THEMES.map((theme) => toolPagePictureFiles(page, app)[theme].source).filter((source) => !exists(source));
}

/**
 * Checks that every variant of every page's picture exists.
 * @param exists - tells whether a file (from the repo root) is there
 * @throws {@link ToolPageError} `TOOL_PAGE_LANGUAGES` naming the page and the first missing file
 */
export function checkPictureFilesExist(pages: readonly PicturePage[], app: AppConfig, exists: (path: string) => boolean): void {
  for (const page of pages) {
    const [missing] = missingPictureFiles(page, app, exists);
    if (missing !== undefined) throw new ToolPageError("TOOL_PAGE_LANGUAGES", `${page.slug}.${page.lang}.md: its picture ${missing} is missing (pnpm docs:images makes it).`);
  }
}
