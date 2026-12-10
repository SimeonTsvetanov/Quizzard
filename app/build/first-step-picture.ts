/**
 * Points Home's eager "How it works" picture at a language's own pictures (SEO pass S-01, DECISIONS 2026-12-10).
 * The first step's picture is Home's largest paint on a phone, so it loads eagerly; it must be the page's language,
 * or every visitor of `/bg/` would fetch an English picture they never see. Used by build/language-pages.ts.
 */

/** The first step's eager picture: a `<picture>` whose `<source>` is the dark copy and whose `<img>` the light one. */
const FIRST = "img.how-shot--first";

/**
 * Makes the first step's eager picture and its two lazy twins (shown when a theme chosen in Settings is not the
 * device's) those of `lang`; the copies they were become ordinary lazy copies again. Leaves a page without the
 * picture as it is.
 * @param doc - the page, in the first language
 * @param lang - the language of the page being written
 * @param firstLang - the language the page was written in (`app.languages[0]`)
 * @throws {@link Error} `LANGUAGE_PAGE` when the step lacks the language's light or dark copy, or the picture its source
 */
export function pointFirstStepPicture(doc: Document, lang: string, firstLang: string): void {
  const first = doc.querySelector<HTMLImageElement>(FIRST);
  const step = first?.closest(".how-step");
  if (!first || !step) return;
  const source = first.parentElement?.querySelector("source");
  const light = step.querySelector(`.how-shot--light.how-shot--${lang}`);
  const dark = step.querySelector(`.how-shot--dark.how-shot--${lang}`);
  if (!source || !light || !dark) throw new Error(`LANGUAGE_PAGE: the first "How it works" step has no light and dark ${lang} copy or no <source> — the ${lang} page cannot be written.`);
  step.querySelectorAll(".how-shot--twin-light").forEach((twin) => { twin.classList.replace("how-shot--twin-light", "how-shot--light"); });
  step.querySelectorAll(".how-shot--twin-dark").forEach((twin) => { twin.classList.replace("how-shot--twin-dark", "how-shot--dark"); });
  light.classList.replace("how-shot--light", "how-shot--twin-light");
  dark.classList.replace("how-shot--dark", "how-shot--twin-dark");
  first.classList.replace(`how-shot--${firstLang}`, `how-shot--${lang}`);
  first.setAttribute("src", light.getAttribute("src") ?? "");
  source.setAttribute("srcset", dark.getAttribute("src") ?? "");
}
