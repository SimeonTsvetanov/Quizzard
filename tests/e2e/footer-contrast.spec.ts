import { expect, test, type Page } from "@playwright/test";
import { app } from "../../app.config.ts";

// The footer's words over the animated background (audit 2026-12-11 F-02): the light hills made the footer text 3.4–3.7:1
// and Home's "Free tools for quiz night:" line on a phone 3.9–4.5:1. Measured as a person sees it: the words are made
// transparent, the background behind each line is photographed, and every pixel of it is compared with the words'
// colour. Light and dark, animated and simple background, Home in English and Bulgarian, a phone and a tool.

// A still scene; the photo is read through a data: picture; no worker, whose "Ready to work offline" note would lie
// over the footer's last line.
test.use({ bypassCSP: true, reducedMotion: "reduce", serviceWorkers: "block" });
test.skip(({ browserName, isMobile }) => browserName !== "chromium" || isMobile, "one engine measures the colours; the cases set their own sizes");

/** WCAG AA for normal text. */
const AA = 4.5;
/**
 * The share of a line's background allowed below {@link AA}: the dark sky's stars are a few bright pixels, and a word
 * over one star pixel is still read against the sky around it.
 */
const STRAY_PIXELS = 0.01;

const PREFIX = `${app.id}:v1:`;

interface Case {
  readonly path: string;
  /** What is on show once the page is drawn: a phone's Home has the line under its tiles instead of the footer. */
  readonly ready: string;
  readonly width: number;
  readonly height: number;
  /** The text elements to measure. */
  readonly selector: string;
}

const FOOTER_TEXT = ".app-footer :is(p, a, span, small, li)";
const CASES: readonly Case[] = [
  { path: "./", ready: ".app-footer", width: 1440, height: 900, selector: FOOTER_TEXT },
  { path: "./bg/", ready: ".app-footer", width: 1440, height: 900, selector: FOOTER_TEXT },
  { path: "./", ready: ".tool-links--home", width: 360, height: 740, selector: ".tool-links--home, .tool-links--home :is(span, a)" },
  { path: "./#/scores", ready: ".app-footer", width: 1440, height: 900, selector: FOOTER_TEXT },
];

/** The lowest contrast of each line that has words of its own, over the share of its pixels {@link STRAY_PIXELS} allows. */
async function lineContrasts(page: Page, selector: string): Promise<{ text: string; contrast: number }[]> {
  const lines = page.locator(selector).filter({ visible: true });
  const results: { text: string; contrast: number }[] = [];
  const count = await lines.count();
  for (let index = 0; index < count; index += 1) {
    const line = lines.nth(index);
    const ownWords = await line.evaluate((element) => [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== ""));
    if (!ownWords) continue;
    await line.scrollIntoViewIfNeeded();
    // The colour the words are drawn in, then the words gone (every line of the footer, so no neighbour lies behind).
    const color = await line.evaluate((element) => getComputedStyle(element).color);
    await page.evaluate((all) => { document.querySelectorAll<HTMLElement>(all).forEach((element) => { element.style.color = "transparent"; }); }, selector);
    const photo = (await line.screenshot({ animations: "disabled" })).toString("base64");
    await page.evaluate((all) => { document.querySelectorAll<HTMLElement>(all).forEach((element) => { element.style.removeProperty("color"); }); }, selector);
    const contrast = await page.evaluate(async ({ photo, color, share }) => {
      const picture = new Image();
      picture.src = `data:image/png;base64,${photo}`;
      await picture.decode();
      const canvas = document.createElement("canvas");
      canvas.width = picture.width;
      canvas.height = picture.height;
      const paint = canvas.getContext("2d", { willReadFrequently: true });
      if (paint === null) return 0;
      const channel = (value: number): number => { const c = value / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
      const luminance = (r: number, g: number, b: number): number => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
      paint.fillStyle = color; // any CSS colour (oklch, color-mix) → sRGB through the canvas
      paint.fillRect(0, 0, 1, 1);
      const [tr = 0, tg = 0, tb = 0] = paint.getImageData(0, 0, 1, 1).data;
      const text = luminance(tr, tg, tb);
      paint.drawImage(picture, 0, 0);
      const pixels = paint.getImageData(0, 0, canvas.width, canvas.height).data;
      const ratios: number[] = [];
      for (let at = 0; at < pixels.length; at += 4) {
        const back = luminance(pixels[at] ?? 0, pixels[at + 1] ?? 0, pixels[at + 2] ?? 0);
        ratios.push((Math.max(text, back) + 0.05) / (Math.min(text, back) + 0.05));
      }
      ratios.sort((a, b) => a - b);
      return ratios[Math.floor(ratios.length * share)] ?? 0;
    }, { photo, color, share: STRAY_PIXELS });
    results.push({ text: (await line.innerText()).trim().slice(0, 40), contrast: Math.round(contrast * 100) / 100 });
  }
  return results;
}

for (const theme of ["light", "dark"] as const) {
  for (const backdrop of ["scene", "simple"] as const) {
    for (const { path, ready, width, height, selector } of CASES) {
      test(`${theme}, ${backdrop} background, ${path} at ${String(width)}px: every footer line is at least ${String(AA)}:1`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.addInitScript(({ prefix, theme, backdrop }) => {
          localStorage.setItem(`${prefix}theme`, JSON.stringify(theme));
          if (backdrop === "simple") localStorage.setItem(`${prefix}backdrop`, JSON.stringify(backdrop));
        }, { prefix: PREFIX, theme, backdrop });
        await page.goto(path);
        await expect(page.locator(ready)).toBeVisible();
        await expect(page.locator("html")).toHaveAttribute("data-backdrop", backdrop);
        const lines = await lineContrasts(page, selector);
        expect(lines.length).toBeGreaterThan(1);
        test.info().annotations.push({ type: "contrast", description: lines.map((line) => `${line.text}: ${String(line.contrast)}`).join(" · ") });
        expect(lines.filter((line) => line.contrast < AA)).toEqual([]);
      });
    }
  }
}
