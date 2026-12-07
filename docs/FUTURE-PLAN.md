# Future plan — name, domain, search, money, email, tutorials

Owner decisions and research from 2026-12-03 … 12-05, kept for when Moni is ready (he buys the domain after
his next salary). Nothing here is built yet. Each step that costs money or is public waits for Moni.

## 1. New name: Quizmage (decided in principle, 2026-12-05)
- Why rename: the SEO/GEO/AEO audit by Encorp.ai (2026-12-03, Moni's PDF) found 8+ other products called
  "Quizzard" (quizzard.com, quizzard.app, quizzardapp.com, quizzard.gr, a CS50 project ChatGPT confuses us with…);
  we rank #8 for our own name.
- Checked 2026-12-05: no trade mark "quizmage" in TMview (Moni's search: "No rows found"); no live product
  (only an abandoned demo repo "Quiz-Mage" on GitHub Pages); 0 GitHub repos named "quizzmage"; no npm packages.
- Rejected: QuizWiz (live trivia app, domains taken), WizQuiz, PubWiz, PubMage, QuizForge (4+ quiz products),
  QuizzForge (sounds the same; a quiz tool on GitHub), ForgeMage (PC game "The Forgemage"), PubQuizard (keeps
  "Quizzard"). Other clean candidates from the name scout: Quizomancy, Pubmancer, Runequiz, Quizhex.
- Main spelling: **Quizmage** (one z — easier to type and dictate); **Quizzmage** as a protective domain that
  redirects. Moni has the final word on the spelling.
- Still to do at rename: new name in `app.config.ts` (single source), logo/wordmark, OG image, manifest,
  README, docs, llms.txt, legal pages, Help; storage keys stay `quizzard:v1:*` (app.id must not change, or data
  is lost — decide with a migration plan if it should).

## 2. Domain (buy after salary)
- Registrar: **Cloudflare Registrar** — sells at the registry's cost (no markup), renewal = registration price,
  free WHOIS privacy, up to 10 years prepaid. Condition: the domain uses Cloudflare DNS (fine for GitHub Pages).
  Alternative: Porkbun (no DNS condition, slightly dearer).
- Price (sources Nov 2026): .com ≈ 11.17 USD/year at Cloudflare after Verisign's +7 % on 2026-11-01
  (10.26 → 10.97 USD wholesale); Verisign may raise up to 7 %/year in the next years. Prepaying 10 years
  (≈ 112 USD, my arithmetic) locks the paid years. EU VAT (20 % in Bulgaria) may be added at checkout.
- Buy: `quizmage.com` for 10 years; optionally `quizzmage.com` (1 year, auto-renew, redirect). Not needed:
  .app (~15 USD/year at Porkbun), .bg.
- Confirm availability at the registrar (RDAP 404 on 2026-12-05 is not proof).
- Hosting stays on **GitHub Pages** (Moni, 2026-12-05). Pages serves a custom domain with free HTTPS.
  Check before the move how GitHub redirects `simeontsvetanov.github.io/Quizzard/` to the custom domain, then
  change `basePath` to `/` (single source in `app.config.ts`) and test e2e against the new URL.

## 3. Search visibility (audit 2026-12-03 → do on the new domain, once)
Order: domain → structure → registration with search engines.
1. Multilingual, logical pages (Moni: "properly multilingual with logical pages"): static pages per tool and
   language, e.g. `/teams/`, `/scores/`, `/answer-sheet/`, `/quiz-maker/` and `/bg/…`, with H1 = the search
   intent, a first sentence with the unique advantage ("free, no account, no player limit, works offline, in
   English and Bulgarian"), how it works, a facts table, 4–6 FAQ, a button that opens the tool, hreflang
   en/bg/x-default, canonical, sitemap. Home tiles as real `<a href>` in the HTML.
2. Home title/H1 with the main intents (e.g. "Free Pub Quiz Maker, Team Generator & Score Keeper").
3. Help/legal pages: H1 + a one-sentence factual description.
4. A short "vs Kahoot" facts table (account, limits, offline, price).
5. Bing Webmaster Tools (import from Search Console), Search Console on the new domain, sitemap, IndexNow in
   the deploy workflow, Request indexing.
6. The hub (`simeontsvetanov.github.io`) links to the app; its robots.txt lists the app's sitemap.
7. Decision for Moni: TeamSync and GG Counter compete for the same searches (teams, scores). The audit
   recommends redirecting them to the app's Teams/Scores pages (option A) or giving each a clearly different
   purpose (option B).
8. Off-site (month 2): AlternativeTo (as a Kahoot alternative), Product Hunt, r/pubquiz, Bulgarian quiz
   Facebook groups, GitHub topics.
Success after 8 weeks (audit): Bing indexes every sitemap URL; ≥ 3 of 10 non-brand Google queries in the
top 20; ChatGPT mentions in ≥ 12/24 answers with a link to our domain; no "CS50 project" confusion.

## 4. Making money (research only, 2026-12-05)
| Option | What it needs | Main risk | Verdict |
|---|---|---|---|
| Accounts (Google/Apple), 1–2 month trial, then one-time ~20 € | a sign-in service (e.g. Supabase/Firebase) + a merchant of record (Paddle or Lemon Squeezy, ~5 % + 0.50 USD per sale, they handle EU VAT); not on GitHub Pages alone | removes our strongest advantage "no account" (audit); big privacy/legal change | not as described |
| **Free core + one-time "Pro" unlock (10–20 €) with a licence key, no account** | merchant of record with licence keys (Lemon Squeezy has them built in); offline signature check in the app | a skilled person can bypass client-side checks — acceptable | **recommended first** |
| Ads | own domain (AdSense usually rejects `*.github.io`), a GDPR consent banner, ads never on the stage | breaks "no cookies"; earns ~nothing at today's traffic | later or never |
| Sell the whole product | users and revenue first (e.g. Acquire.com) | code is public under MIT — today's code stays free to copy; only future versions could be closed; browser code can only be obfuscated | not now |
| Paid branded edition for pubs/quiz companies | logo/colours on stage, question packs | sales effort | idea to test |
Pro ideas: venue logo and colours on the stage, more heroes, more music packs, no "Made with" mark.
Rule: GitHub Pages must not be "primarily … commercial transactions or SaaS" (GitHub Pages limits) — payment
pages live at the merchant of record; a mostly paid app would need a host that allows commercial use.

## 5. Official e-mail (needs the domain)
- Receive free: Cloudflare Email Routing forwards e.g. `hello@` / `support@` to Moni's Gmail.
- Send as the domain: Gmail "Send mail as" via Cloudflare Email Sending (reported ~5 USD/month, price not
  verified) or the older free Gmail-SMTP way (may reveal the Gmail address). Full mailboxes: Google Workspace,
  Zoho, Proton — prices to check when needed.
- Start with free forwarding; update `app.config.ts` contact e-mail, legal notice and privacy page then.

## 6. Tutorials (discuss with Moni first — after the app is "clean")
Moni, 2026-12-05: tutorials on how to make and run a quiz — videos or something similar — and in-app coach
marks (a bubble that shows what to do, with "don't show again"). Do this after the other work, so the
screens no longer change. Options to compare then: short silent screen videos/GIFs per task generated from
Playwright (always current), an interactive "try a sample quiz" walk-through, coach marks on first use only.

### 6a. "How it works" clips — frozen until after the rename (Moni, 2026-12-07)
A trial on 2026-12-07 recorded three clips from the real app (Make 5.7 s, Play 5.9 s, Score 8.7 s; MP4 800 px,
≈ 470 KB light / 490 KB dark for all three, vs ≈ 70 KB for today's three pictures). Not in the app. Moni's notes for
the real version:
- Slower, each beat on screen long enough to read (logical timing, not a fixed speed-up); higher quality is fine —
  the files are small.
- After each clip, the app's logo for a moment (an end card), so it ends beautifully.
- Rename-proof: no hard-coded name. Generate the clips like the pictures (Playwright from the built app, names from
  `app.config.ts`, the end card from `brand/`), so a new name means re-running one script. Today the name shows in
  the editor header, the stage's corner mark, the title slide and the podium — all from the config.
- How the trial was made: CDP `Page.startScreencast` (JPEG, frame timestamps + marks per beat) → system ffmpeg
  (cut by marks, crossfades 0.25 s). Editor at a 1280 × 800 window with `zoom: 1.6` (the 800 × 500 layout, sharp);
  the stage without zoom (it sizes itself to the window) with its bottom toolbar cropped. Playwright's own video
  needs its ffmpeg build, which is not installed here.
- When built: lazy, start only on screen, pause button, pictures stay for reduced motion; English + Bulgarian.

## 7. Design research (2026-12-05)
How the most visited sites and apps (apple.com, Canva, Duolingo, Kahoot, pubquiz.io …) funnel a first-time visitor to a
first success: [research/DESIGN-2026-12-05.md](research/DESIGN-2026-12-05.md) (Top 10 changes in §5). Key points: one
message and one main button per screen; a first success before any setup (sample quizzes, AI door in one step); the
wizard guides at the right moment, no up-front tours.

## 8. Easier AI hand-off (research 2026-12-05, waiting for Moni's choice)
- Only ChatGPT fills its input box from a link with a prompt this long (`chatgpt.com/?q=`, not documented, the
  person still presses Send; links up to 60,000 characters accepted, measured). Claude: desktop app only, cut at
  ~14,000 characters; Gemini: no such link; Copilot ~8,100 and reported empty; Grok ~7,700. Our prompt: 7,600–13,400
  characters (measured).
- Hiding the questions/answers from the quiz maker: no free tier guarantees it. Best: the assistant writes the quiz into a
  downloadable `.txt` file and says only "download it and open it in Quizzard" (ChatGPT/Claude/Gemini free can create
  files in Dec 2026); Quizzard adds "Open file" + drag and drop (the Android share target already takes files).
  Encoding answers (base64/ROT13) rejected: silent wrong answers, no ROT13 for Cyrillic.
