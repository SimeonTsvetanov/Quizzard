// `pnpm docs:images` also makes the tool pages' pictures in every language on show but the first (SEO pass S-02): the
// screen of the English docs picture (tests/docs/shots.ts TOOL_SHOTS — same viewport, same state, same seeded random
// source) with its UI and its sample data in the page's language (tests/docs/tool-languages.ts). Each is written where
// the page's own `picture` field points (scripts/tool-page-pictures.ts: content/pages/pictures/<name>-<theme>-<lang>.webp,
// committed — the build does not run a browser), encoded as the generator encodes the English ones.
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { app, type AppLang } from "../../app.config.ts";
import { languagePath } from "../../scripts/seo.ts";
import { PICTURE_THEMES, TOOL_PAGE_WEBP, pictureLanguage, toolPagePictureFiles } from "../../scripts/tool-page-pictures.ts";
import { parseToolPage } from "../../scripts/tool-pages.ts";
import { HIDE_TOASTS, RANDOM_SEED, VIEWPORTS, seedRandom } from "./capture.ts";
import { TOOL_SHOTS, tipsSeen } from "./shots.ts";
import { TOOL_SHOT_LANGUAGES } from "./tool-languages.ts";

/** The language of a tool page's own content file, as the generator reads it. */
function contentPage(slug: string, lang: AppLang): ReturnType<typeof parseToolPage> {
  return parseToolPage(`${slug}.${lang}.md`, readFileSync(new URL(`../../content/pages/${slug}.${lang}.md`, import.meta.url), "utf8"), app);
}

for (const { slug, route } of app.toolPages) {
  for (const lang of app.languages.slice(1)) {
    for (const colorScheme of PICTURE_THEMES) {
      test(`tool page picture ${slug} ${lang} ${colorScheme}`, async ({ browser }) => {
        const [shot, language] = [TOOL_SHOTS[route], lang === "en" ? undefined : TOOL_SHOT_LANGUAGES[lang]];
        if (shot === undefined || language === undefined) throw new Error(`${slug} ${lang}: no tool shot for ${route} or no sample data for ${lang} (tests/docs/shots.ts, tool-languages.ts)`);
        const page = contentPage(slug, lang);
        // The file the page shows: never a shared one (scripts/tool-page-pictures.ts refuses that at generate).
        expect(pictureLanguage(page.picture, app), `${slug}.${lang}.md picture`).toBe(lang);
        const context = await browser.newContext({ viewport: VIEWPORTS[shot.device], deviceScaleFactor: 2, colorScheme, reducedMotion: "reduce", locale: lang, bypassCSP: true });
        await context.addInitScript(seedRandom, RANDOM_SEED);
        await context.addInitScript(tipsSeen);
        const tab = await context.newPage();
        await tab.goto(`./${languagePath(app, lang)}`);
        await expect(tab.getByRole("heading", { level: 1 })).toBeVisible(); // explicit ready signal, never networkidle
        await expect(tab.locator("html")).toHaveAttribute("lang", lang);
        await shot.show(tab, language);
        await tab.mouse.move(-1, -1); // no hover state in the picture
        const png = await tab.screenshot({ animations: "disabled", style: HIDE_TOASTS });
        await sharp(png).resize({ width: TOOL_PAGE_WEBP.maxWidth, withoutEnlargement: true }).webp({ quality: TOOL_PAGE_WEBP.quality }).toFile(toolPagePictureFiles(page, app)[colorScheme].source);
        await context.close();
      });
    }
  }
}
