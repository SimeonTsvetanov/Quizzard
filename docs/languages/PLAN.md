# Languages and search pages — PLAN

Status: **approved by Moni on 2026-12-07**; spec: [SPEC.md](SPEC.md). Done: S-01, S-02 (Moni, 2026-12-07), S-03 and step 1 (L-01 … L-07, in 0.55.0; as built: DECISIONS 2026-12-07). Step 1 is live since 2026-12-08 (0.55.0; live check in STATUS). S-04: the hub page lists Quizmage since 2026-12-08 (`simeontsvetanov.github.io` `6c2662f`); S-05 is in `docs/LISTINGS.md`. Open: L-08 on a real phone, the repo's "About → Website" (Moni). Every task ends green (`pnpm verify`) **Step 2 is live since 2026-12-08 (0.56.0): P-01 … P-06; as built and what differs from this plan: DECISIONS 2026-12-08; live check in STATUS.** Next: step 3 (German); Moni decides whether playing alone (docs/quiz-creator/SOLO-SPEC.md) comes first.
and deployable; each step is one release after Moni's "пускай". Facts checked on 2026-12-07 are in §6.

Findings from reading the code that shape this plan:
- `app/index.html` is one English template; `app/vite.config.ts` `appHtml()` fills `%APP_*%` from `app.config.ts`;
  the other language is applied in the browser (`app/src/i18n/index.ts` `applyStatic()`: `data-i18n`,
  `data-i18n-aria-label`, `data-text`). So a build step can apply the same dictionaries to the same attributes and
  write `bg/index.html` and `de/index.html` — one template, no second copy of the markup.
- Paths in the template are relative (`./logo.svg`, `./privacy/`, `./src/main.ts`): the language copies need
  root-absolute ones (`basePath` + path); Vite's own asset URLs already are.
- Language choice: `pick()` = `?lang=` → pref `lang` → `en`. `setLanguage()` re-renders in place.
- `"en" | "bg"` is written out in ~45 places (contracts of the four mini-apps, `Lang` of the player, quiz
  `language`, AI draft: `DRAFT_LANGUAGES`, `IssueLang`, `guide.ts`, `check-prompt.ts`, `hand-over.ts` buttons,
  `ai-prefs`, `ai-avoid`, `TOPIC_IDEAS`, `round-rules`, heroes' words + their validator, `number-text.ts`,
  `PICTURE_WIKIS`, the player menu's two language buttons). German touches each.
- Static pages (`scripts/generate.ts` + `scripts/page-assets/page.html`): policies and `/tools/` are English, one
  shell, absolute `/APP_BASE/` paths — the tool pages reuse it with a language and an alternates block.
- The service worker precaches every `*.html` in `dist` (`globPatterns`), serves precached pages first and sends
  other navigations to the network; `ignoreURLParametersMatching: [/.*/]`. Language folders written before the
  PWA plugin's `closeBundle` are precached without new rules. Tool pages must NOT be precached (not needed
  offline): `globIgnores`.
- Forge `seo-check.mjs` fails on any hreflang ("no hreflang" is a forge rule): it needs a switch for an app with
  language folders — a forge change through `/learn` (§5).

## Step 0 — Search consoles and links (no release needed; Moni's accounts)
- **S-01** Search Console Domain property `quizmage.com`: Moni opens "Add property → Domain", pastes the `TXT`
  value in chat; Claude shows the exact record and adds it at Cloudflare (DNS only); Moni presses Verify, then
  Sitemaps → `https://quizmage.com/sitemap.xml`. Claude never signs in and presses nothing in the console.
- **S-02** Bing Webmaster Tools: Moni imports the site from Search Console (or verifies by a DNS record Claude adds).
- **S-03** IndexNow: key file `app/public/<key>.txt` (generated name, committed), a step in `deploy.yml` after the
  deploy that POSTs the sitemap's URLs to `api.indexnow.org` and fails soft (a warning, never a red deploy).
  Ships with step 1.
- **S-04** Links to `https://quizmage.com/`: forge catalog (`plugins/forge/apps.json` + generated tables; id and
  repo unchanged) — done 2026-12-07 on the forge branch. The hub page (`simeontsvetanov.github.io`) does not list
  the app at all today: add it (a change on the hub's `main`: Moni's go; its robots.txt needs no Quizmage sitemap —
  the app has its own host). TeamSync and GG Counter do not link to it either: see D7. GitHub repo "About →
  Website": Moni.
- **S-05** `docs/LISTINGS.md`: record the two consoles (date, property type, who verified).

## Step 1 — Language addresses for English + Bulgarian (release 0.55.0)
- **L-01** Decision entries (DECISIONS: replaces 2026-11-06 for this app; D1–D7 as Moni answers them); `AppConfig`
  gains nothing new — `languages` stays the single list; a pure helper `langPath(lang)` (`""`, `"bg/"`, `"de/"`)
  and `langFromPath(pathname, basePath)` in `packages/core` with tests (unknown folder → English).
- **L-02** Build: `appHtml()` writes one page per language. For each extra language: fill `%APP_*%` from
  `appText(lang)`, apply the shell dictionary to `data-i18n` / `data-i18n-aria-label` / `data-text` with an HTML
  parser (never regex on markup), set `<html lang>`, make relative paths root-absolute, emit `<lang>/index.html`.
  A unit test: no English sentence of the dictionary is left in `bg/index.html`; the same element count as English.
- **L-03** Head per language (`scripts/seo.ts`, tested): self canonical, `hreflang` set (all languages + itself +
  `x-default` → `/`), `og:locale` + `og:locale:alternate`, `og:url`, JSON-LD `inLanguage` and FAQ in that language,
  `WebSite` item on each Home (name, url, `inLanguage`); ~~og-image stays one (English tagline is the brand line)~~ —
  changed by SEO pass S-03 (DECISIONS 2026-12-10): every page has its own share picture in its language. Home in each
  language: logo, name and that language's tagline (`og-image.png` stays the English Home's address, the others are
  `og/home-<lang>.png`); each tool page: its H1 in large letters over the logo and name (`og/<slug>-<lang>.png`). All
  drawn by `pnpm generate` (scripts/og-cards.ts) in Unbounded/Manrope as outlines, never precached; `og:image:alt` names
  the words the picture shows, in the page's language.
- **L-04** App: `pick()` = address → (at `/` only) saved choice or `?lang=` → move to that address
  (`location.replace`, hash kept) → English. `setLanguage()` saves and navigates. `screenUrl()`, the brand link,
  the footer/menu policy links and share links use the language address. Footer gets a language list with real
  links (`<a hreflang lang>`), also in the static HTML.
- **L-05** Sitemap with alternates (`xmlns:xhtml`, each `<url>` lists every version and itself; `lastmod` as today);
  `llms.txt` names the language addresses; robots.txt unchanged.
- **L-06** PWA: language pages precached; the manifest stays one (`start_url` `/`; L-04 moves a saved language);
  the update prompt and offline 404 work from `/bg/` (the 404 page's "Back" link goes to the visitor's language
  when it can tell from the path).
- **L-07** Tests: unit (helpers, head, sitemap, reciprocal hreflang walk over the built `dist`); e2e
  (`languages.spec.ts`: `/bg/` without JavaScript shows Bulgarian; switch both ways keeps the open tool; saved
  choice at `/` moves; `?lang=bg` moves; offline reload at `/bg/`; the existing specs that use `?lang=bg` keep
  passing through the move). Size budgets: Home JS unchanged; each language page ≤ the English page + 15 %.
- **L-08** Live check after release: `curl` of `/bg/` (title, H1, FAQ in Bulgarian, hreflang set), `seo-check` with
  the language switch (§5) or its hreflang finding recorded as expected, Lighthouse SEO, a real phone if Moni can.

## Step 2 — Tool pages + Home title (release 0.56.0, English + Bulgarian)
- **P-01** Content source `content/pages/<slug>.<lang>.md` with front matter (title ≤ 60, description ≤ 155, H1,
  button label, tool route, picture, facts rows, FAQ) — validated by a Zod schema in `scripts/tool-pages.ts`; the
  same number of steps, facts and questions in every language (as `generate.ts` already checks for `l10n`).
  Texts by `geo-content.md` rules: plain facts, numbers and limits from the code, nothing aimed at assistants.
- **P-02** Generator: the static shell gets a language, a head block (canonical, hreflang, OG), a breadcrumb, a
  language list; JSON-LD per page: `WebApplication` (the tool as a feature of Quizmage: `isPartOf` the site) +
  `FAQPage` as data + `BreadcrumbList`. One picture per page from `docs/images` (light + dark, per language where
  the UI shows text), real `<img>` with alt and sizes (no layout shift).
- **P-03** Links: Home's static HTML gets a "Tools" list with real `<a href>` to the four pages (audit: tiles are
  built by JavaScript); each tool's Help gets "About this tool" → its page; the pages link to each other.
- **P-04** Home title, description and the line under the name (D5), in English and Bulgarian (the Bulgarian
  tagline has been waiting for Moni since PLAN T-19 — proposed with this step); Help and legal pages: one H1 and a
  one-sentence description each (audit §3.3). Picture of Home for Moni before release.
- **P-05** "vs Kahoot" table on `/quiz-maker/` if D6 = yes: each cell with its source and the date read;
  `legal-reviewer` verdict in DECISIONS.
- **P-06** Sitemap (+ alternates, `lastmod` = the content file's own "Last updated" line), `llms.txt` "Use it"
  links, `globIgnores` for the tool pages, e2e (button opens the tool in the page's language; no-JS text), a11y
  check, `seo-check`/`geo-check` per page, Lighthouse.

## Step 3 — German (release 0.58.0; 0.57.0 was playing alone)
- **G-01** Types first: one `Lang` list per package widened to `"de"` and every `=== "bg" ? "bg" : "en"` replaced
  by a lookup, so a fourth language later is a data change. Compiler-led; no behaviour change (tests stay green).
- **G-02** Texts: shell, four mini-apps, player, heroes' words (+ validator families), tips, samples (two German
  sample quizzes written for a German pub quiz, not translated word for word), `app.config.l10n.de`, tool pages,
  Home pictures (`pnpm docs:images` set for `de`). A glossary first (`docs/languages/GLOSSARY-de.md`: Quiz, Runde,
  Team, Punkte, Antwortbogen, Quizmaster, Bestenliste …) so one word means one thing everywhere.
- **G-03** Quiz language `de`: AI form and prompts, `DRAFT_LANGUAGES` (+ how an assistant may write the language),
  issue messages, check prompt, hand-over line, `number-text` (`1.000,5`), ordinals, quotation marks, topic ideas,
  round rules; pictures: `de.wikipedia.org` in `PICTURE_WIKIS` + CSP `connect-src` + Privacy ("Pictures for a
  quiz made with AI") in the same commit + `compliance-check`.
- **G-04** Layout: German words are ~30 % longer — screenshot matrix of every screen at 360 px in German
  (`ux-reviewer`), fixes with tokens only; the stage at 16:9 with German captions.
- **G-05** `languages: ["en","bg","de"]`, `/de/` pages, hreflang sets grow by one everywhere (the reciprocal-walk
  test of L-07 proves it), FAQ item "Is Quizmage available in …" names the three languages, user docs note.
- **G-06** The German review of D3 (a person reads the glossary, Home, one tool page and one played quiz), then
  release; without a reader: the "beta" mark of D3.

## Step 4 — Legal texts in Bulgarian and German (a release of its own, if D4 = yes; 0.59.0 became the audit release and 0.60.0 the Answer sheet's)
- **T-01** `content/legal/<slug>.<lang>.md`, the same placeholders and "Last updated"; a line at the top of each
  translation: the English text prevails. Addresses `/bg/privacy/` …, `/de/datenschutz/` is NOT used (same slugs).
- **T-02** In-app dialogs load the page of the current language; hreflang + sitemap; `legal-reviewer` run (also:
  whether a German "Impressum" label is wanted for the legal notice — the provider is in Bulgaria) and the lawyer
  list updated.

## Later
Hindi and Chinese (fonts first: system fonts for Devanagari/Han, a check of every screen), translated user docs,
off-site listings (AlternativeTo, Product Hunt, r/pubquiz, Bulgarian quiz groups — each with Moni's approval).

## 5. Forge follow-ups (through `/learn`, with Moni's approval — not part of the app's releases)
- `seo-check.mjs`: accept reciprocal hreflang for an app that declares language folders (today: any hreflang fails).
- `growth` rule 2 / `seo-geo` §2: "one English URL per app" stays the default; add "an app on its own domain may
  have language folders — see sites §4". Template: `appHtml()` per language, `sitemapXml` alternates.
- `compliance-check-pages.mjs`: fills `{privacy email}` and `{support email}` (open since 0.53.2).

## 6. Facts checked 2026-12-07 (official pages, read the same day)
- Google, localized versions: "Each language version must list itself as well as all other language versions";
  "If two pages don't both point to each other, the tags will be ignored"; `x-default` "is recommended"; a language
  code alone (`de`) is allowed; HTML, HTTP header or sitemap — combining them brings no benefit. Sitemap: each
  `<url>` lists every version "including itself" with `xhtml:link`.
  https://developers.google.com/search/docs/specialty/international/localized-versions
- Google, multi-regional sites: different URLs per language are recommended; `?loc=de` parameters "Not
  recommended"; "Avoid automatically redirecting users from one language version of a site to a different language
  version"; "Consider adding hyperlinks to other language versions"; translating only the boilerplate is a bad
  experience; "Google uses the visible content of your page to determine its language".
  https://developers.google.com/search/docs/specialty/international/managing-multi-regional-sites
- Google, locale-adaptive pages: Googlebot sends no `Accept-Language` and mostly crawls from US addresses.
  https://developers.google.com/search/docs/specialty/international/locale-adaptive-pages
- Search Console, Change of Address: "can be used only on properties at the domain level"; "You cannot move
  properties at the path level". https://support.google.com/webmasters/answer/9370220
- Search Console properties: a Domain property covers all subdomains and protocols and is verified by DNS only;
  HTML tag/file verify URL-prefix properties only. https://support.google.com/webmasters/answer/34592 ·
  https://support.google.com/webmasters/answer/9008080
- Site move: keep the 301s "generally at least 1 year"; self canonical on each new URL; submit the new sitemap.
  https://developers.google.com/search/docs/crawling-indexing/site-move-with-url-changes
- IndexNow: key 8–128 characters (a–z, A–Z, 0–9, dash) in `/<key>.txt` at the root; POST `/indexnow` with
  `{host, key, keyLocation?, urlList}`, up to 10,000 URLs. https://www.indexnow.org/documentation
- Not verified (Bing's help pages need JavaScript): the import-from-Search-Console steps — read them on screen with
  Moni in S-02.
- Live on 2026-12-07 21:58 UTC (`curl`): `https://simeontsvetanov.github.io/Quizzard/` → 301 `https://quizmage.com/`;
  a path below it → 301 to the same path on `http://quizmage.com/…`, which answers 301 to https (two hops);
  `http://quizmage.com/` and `https://www.quizmage.com/` → 301 `https://quizmage.com/`.
