# Languages and search pages — SPEC

Status: **approved by Moni on 2026-12-07** ("за всичко ти казвам да": D1–D7 as recommended; D3 has no named reader yet, so German ships marked "beta" unless one is found). Step 0 and step 1 are built (PLAN). Owner request (Moni, 2026-12-07): "now that
we have a real domain … a page for bg, en, de … the way SEO requires; Hindi and Chinese later", plus the open items
of the Encorp.ai audit of 2026-12-03 (FUTURE-PLAN §3). Plan: [PLAN.md](PLAN.md).

This replaces, for Quizmage only, the rule "one English URL per app, no hreflang" (DECISIONS 2026-11-06). That rule
was written for apps below `simeontsvetanov.github.io/<app>/`; Quizmage now owns its host.

## 1. Why
- Today every address shows English HTML to a crawler; Bulgarian exists only after JavaScript runs and a choice in
  Settings. Google: "Google recommends using different URLs for each language version of a page rather than using
  cookies or browser settings", and "Google uses the visible content of your page to determine its language" (not
  `lang`, not the URL). So Bulgarian and German searches cannot find the app today.
- The audit: no page answers one search ("random team generator", "pub quiz maker", "score keeper"); Home's title
  and H1 name no intent; 8+ other products were called Quizzard (solved by the rename).

## 2. What a visitor and a crawler get
1. **One address per language**, English at the root (unchanged): `/` (en, also `x-default`), `/bg/`, `/de/`.
   Later `/hi/`, `/zh/` — added the same way, nothing moves.
2. **Each address is the app itself** with its static HTML already in that language before JavaScript runs: title,
   description, H1, lead, "How it works", FAQ, footer, menu labels, the no-JavaScript text, JSON-LD.
3. **A page per tool and language**, static and fast, that answers one search and opens the tool:

   | Tool | English | Bulgarian | German |
   |---|---|---|---|
   | Quizzes | `/quiz-maker/` | `/bg/quiz-maker/` | `/de/quiz-maker/` |
   | Teams | `/team-generator/` | `/bg/team-generator/` | `/de/team-generator/` |
   | Scores | `/score-keeper/` | `/bg/score-keeper/` | `/de/score-keeper/` |
   | Answer sheet | `/answer-sheet/` | `/bg/answer-sheet/` | `/de/answer-sheet/` |

   Each has: H1 = the search it answers, one sentence with what is special (free, no account, no player limit,
   offline, on your device), 3 steps with one picture of the real tool, a facts table, 4–6 questions, a button
   "Open …" (`/#/teams`, `/bg/#/teams` …), links to the other three tools and to Home. The same slugs in every
   language (one map, no Cyrillic in addresses).
4. **Links between languages**: every page lists all its versions with `hreflang` (`en`, `bg`, `de`, `x-default` →
   the English one), each version lists itself too; the sitemap carries the same sets (`xhtml:link`). Canonical =
   the page's own address. A visible language list in the footer of every page (real links).
5. **Legal pages** (Terms, Privacy, AI notice, Legal notice, Contact): see decision D4.

## 3. How the app picks its language (replaces `?lang=` → saved choice → English)
- The address decides: `/bg/…` is Bulgarian, `/de/…` German, everything else English.
- Settings → Language moves to the same screen at that language's address and remembers the choice.
- A browser that has a remembered choice and opens `/` (the installed app's start address, or an English link) is
  moved once to its language's address (`location.replace`, same `#/…`). Only the person's own saved choice does
  this — never the browser's language or the IP (Google: "Avoid automatically redirecting users from one language
  version of a site to a different language version"); a crawler has no saved choice and always gets English at `/`.
- Old links with `?lang=bg` keep working: they move to `/bg/`.
- Offline: `/bg/` and `/de/` are precached like `/` (≈ 10 KB each, same scripts).
- Mini-apps, the player and an exported quiz file get the language from the shell as today.

## 4. German (a full new UI language)
Everything a person reads: shell (249 lines), Teams, Scores (+ its help), Answer sheet, Quizzes, the stage (player),
heroes' words, the two sample quizzes, tips, `app.config` texts (description, help steps, features, 10 FAQ), Home's
"How it works" pictures, the tool pages. Also the language of a quiz: `"de"` joins `"en" | "bg"` for a quiz's own
language, "Make a quiz with AI" (form, prompts, the answer checker's messages), number reading (`1.000,5`), ordinals
("3." / "Dritter"), quotation marks („…“), pictures from `de.wikipedia.org` (a new address in the CSP and in Privacy).
User docs (`docs/`) stay English.
Tone: informal **du** (usual for consumer apps in German; the Bulgarian texts stay formal "Вие").

## 5. Search engines (Moni's accounts; steps prepared for him)
- Google Search Console: a **Domain property** `quizmage.com` (covers http/https/www and every path; verified by
  one DNS `TXT` record that Claude adds at Cloudflare after Moni pastes the value). Submit `sitemap.xml`. The
  Change of Address tool cannot be used: the old site was a path below `github.io` ("You cannot move properties
  at the path level") — the 301 redirects do that job.
- Bing Webmaster Tools: import from Search Console. IndexNow: a key file at the root and one request from the
  deploy workflow per release (Bing, Yandex and others; not Google).
- `WebSite` structured data on Home (the site name in results works only at a host root — now ours).

## 6. Not in this work
Hindi and Chinese (later; they need fonts for Devanagari and Han, right now the app ships Latin + Cyrillic);
translated user docs; ads; any server; changing saved data or storage keys; the TeamSync / GG Counter decision
(D6 only records it); off-site listings (FUTURE-PLAN §3.8, month 2, each with Moni's approval).

## 7. Decisions for Moni (each with a recommendation)
- **D1 Addresses** — `/`, `/bg/`, `/de/` and the tool slugs of §2.3. *Recommended as written.*
- **D2 Order** — (1) search consoles now, (2) language addresses for English + Bulgarian, (3) tool pages + Home
  title/H1, (4) German, (5) legal texts in bg + de. Each step is a release. *Recommended*: Bulgarian is already
  translated, so 2 and 3 bring results first; German is the largest piece.
- **D3 Who checks the German** — Claude writes it; Google asks for translations "by people or checked by them".
  Can a German speaker read the texts before release? *If nobody can: release it and mark German as "beta" in
  Settings until someone has.*
- **D4 Legal texts** — today English only, also for Bulgarian users. For people addressed in their language the
  privacy information should be in that language (GDPR Art. 12: "clear and plain language"; EDPB transparency
  guidelines WP260 rev.01: a translation where the controller targets people who speak another language — to be
  confirmed by `legal-reviewer` in step 5). *Recommended*: translate all five pages to bg and de in step 5,
  English stays the binding version ("the English text prevails"), `legal-reviewer` checks; until then the bg/de
  pages link to the English texts and say so.
- **D5 Home's H1 and title** — title "Quizmage — Free Pub Quiz Maker, Teams & Score Keeper" (52 characters); H1
  stays the name with the intents in the line below it, or the H1 becomes the sentence. *Recommended*: keep the
  big name, make the line under it the intent sentence, show Moni a picture before release.
- **D6 "vs Kahoot"** — a small facts table (account, player limit, offline, price) on `/quiz-maker/`. Facts about
  another product must be true on the day, sourced and dated (EU rules on comparative advertising).
  *Recommended*: yes, with a date and a source link, checked by `legal-reviewer`; re-checked at each release.
- **D7 TeamSync and GG Counter** compete with `/team-generator/` and `/score-keeper/` for the same searches.
  *Recommended (audit option B)*: keep both sites, each links to Quizmage ("part of Quizmage — the full quiz
  toolkit"), no redirect now; decide again after 8 weeks of Search Console numbers.

## 8. Done when
- `curl` (no JavaScript) of `/bg/` and `/de/` shows that language in title, H1, lead, FAQ; `seo-check` and
  `geo-check` pass on every language Home and every tool page; hreflang sets are reciprocal (a test walks them);
  every sitemap URL answers 200 and lists its alternates.
- Lighthouse SEO 100 on `/`, `/bg/`, `/de/` and one tool page per language; Home's size budgets hold.
- Installed app + saved Bulgarian opens Bulgarian offline; Settings → Language switches both ways; old `?lang=bg`
  links work; e2e in the three languages for Home and one flow per tool.
- Search Console shows the Domain property verified and the sitemap read; Bing shows the site.
