import { expect, test, type APIRequestContext } from "@playwright/test";
import { app as config, type AppConfig } from "../../app.config.ts";
import { OG_IMAGE, languagePath, toolPagePath } from "../../scripts/seo.ts";

// SEO pass S-03 (DECISIONS 2026-12-10): every Home and every tool page in every language names its own share picture,
// and that picture is a real 1200×630 PNG at the address the head gives (made by `pnpm generate`, never precached).
const app: AppConfig = config;

/** The served pages, as paths below the app's address: each language's Home and each tool page in each language. */
const PAGES = app.languages.flatMap((lang) => [languagePath(app, lang), ...app.toolPages.map(({ slug }) => toolPagePath(app, slug, lang))]);

/** The `content` of a head tag of the served HTML, as a crawler without JavaScript reads it. */
function metaOf(html: string, property: string): string {
  return new RegExp(`<meta property="${property}" content="([^"]*)"`).exec(html)?.[1] ?? "";
}

/** The width and height of a PNG, from its IHDR chunk (bytes 16–23). */
function pngSize(bytes: Buffer): { readonly width: number; readonly height: number } {
  expect(bytes.subarray(1, 4).toString("latin1")).toBe("PNG");
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/** Fetches a page's share picture through the preview server: its absolute address mapped onto the local one. */
async function cardOf(request: APIRequestContext, path: string): Promise<{ readonly image: string; readonly html: string }> {
  const page = await request.get(`./${path}`);
  expect(page.status(), path).toBe(200);
  const html = await page.text();
  return { image: metaOf(html, "og:image"), html };
}

test.use({ serviceWorkers: "block" });

test(`all ${String(PAGES.length)} pages name a share picture of their own`, async ({ request }) => {
  const images = await Promise.all(PAGES.map(async (path) => (await cardOf(request, path)).image));
  expect(new Set(images).size).toBe(PAGES.length);
  expect(images[0]).toBe(`${app.url}${OG_IMAGE.file}`); // the English Home keeps the address shared in the wild
});

for (const path of PAGES) {
  test(`/${path}: og:image answers 200 as a 1200×630 PNG, its head tags complete`, async ({ request }) => {
    const { image, html } = await cardOf(request, path);
    expect(image.startsWith(app.url), image).toBe(true);
    expect(metaOf(html, "og:image:width")).toBe(String(OG_IMAGE.width));
    expect(metaOf(html, "og:image:height")).toBe(String(OG_IMAGE.height));
    expect(metaOf(html, "og:image:type")).toBe(OG_IMAGE.type);
    expect(metaOf(html, "og:image:alt")).not.toBe("");
    expect(metaOf(html, "og:image:alt")).not.toMatch(/kahoot/i);
    const response = await request.get(`./${image.slice(app.url.length)}`);
    expect(response.status(), image).toBe(200);
    expect(response.headers()["content-type"], image).toContain("image/png");
    expect(pngSize(await response.body())).toEqual({ width: OG_IMAGE.width, height: OG_IMAGE.height });
  });
}

test("the service worker precaches no share picture", async ({ request }) => {
  const worker = await (await request.get("./service-worker.js")).text();
  expect(worker).toMatch(/url:"index\.html"/); // the list is there and read as it is written
  expect(worker).not.toMatch(/url:"(?:og-image\.png|og\/[^"]*)"/);
});
