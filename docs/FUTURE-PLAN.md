# Future plan — name, domain, search, money, email, tutorials

Owner decisions and research from 2026-12-03 … 12-05, kept for when Moni is ready (he buys the domain after
his next salary). **Done since:** the name Quizmage (0.54.0, §1), the domain quizmage.com (§2) and the languages and search pages (§3, docs/languages). The rest is not built. Each step that costs money or is public waits for Moni.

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
  Checked 2026-12-07 (curl on two live project sites: `twbs.github.io/bootstrap/` → `getbootstrap.com/`,
  `jekyll.github.io/jekyll/` → `jekyllrb.com/`): the old project address answers **301** to the custom domain
  and keeps the path. GitHub's custom-domain docs do not describe this, so test it again on the day of the move.
  The repo keeps the name Quizzard (a rename would change the old address). Then change `basePath` to `/`
  (single source in `app.config.ts`) and test e2e against the new URL.
- Bought 2026-12-07: `quizmage.com` at Cloudflare Registrar; DNS zone active (name servers `asa` and `brett`),
  only the Email Routing records (3 MX, SPF, DKIM) exist. DNS for Pages, from GitHub's docs (read 2026-12-07):
  apex `A` 185.199.108.153, .109.153, .110.153, .111.153; `AAAA` 2606:50c0:8000::153, 8001, 8002, 8003;
  `www` `CNAME` → `simeontsvetanov.github.io`. All "DNS only" (not proxied) so GitHub can issue the certificate.
  GitHub recommends verifying the domain in the account's Pages settings first (a `TXT` record).

## 3. Search visibility (audit 2026-12-03 → do on the new domain, once)
Since 2026-12-07 this section is worked through `docs/languages/SPEC.md` and `PLAN.md` (approved by Moni); the list below is the audit's, kept for reference.
Order: domain → structure → registration with search engines.
1. Multilingual, logical pages (Moni: "properly multilingual with logical pages"): static pages per tool and
   language, e.g. `/teams/`, `/scores/`, `/answer-sheet/`, `/quiz-maker/` and `/bg/…`, with H1 = the search
   intent, a first sentence with the unique advantage ("free, no account, no player limit, works offline, in
   English and Bulgarian"), how it works, a facts table, 4–6 FAQ, a button that opens the tool, hreflang
   en/bg/x-default, canonical, sitemap. Home tiles as real `<a href>` in the HTML.
   Moni 2026-12-07 ("now that we have a real domain"): do this next, right after the move to quizmage.com —
   own pages per language for **English, Bulgarian and German** now, **Hindi and Chinese** later, "the way SEO
   requires". German is a new UI language (shell, four tools, player, legal texts, user docs), so it is a
   feature of its own: spec → plan → Moni's OK first. It replaces the rule "one English URL per app, no
   hreflang" (DECISIONS 2026-11-06) — record that with the spec. The move keeps English at the root, so
   `/bg/…` and `/de/…` are added later without changing any address again.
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

## 4. Making money and distribution (research 2026-12-07; nothing built, nothing decided)
Full report with sources, what is verified / estimated / unconfirmed: [research/MONETIZATION-2026-12-07.md](research/MONETIZATION-2026-12-07.md).
It replaces the short table of 2026-12-05 (Lemon Squeezy, recommended then, closed sign-ups on 2026-11-16 and stops on 2027-03-31).
Moni's idea (2026-12-07): ads in the free version, a paid version without ads (accounts → server, maybe Cloudflare), an Android
app on Google Play; prepare for every scenario, build none of it yet.

What the research found:
- **Ads last, probably never.** Meta serves apps only (since 2020-04-11). AdSense: no ads on tool or stage screens, a consent
  banner for EEA visitors, a looser CSP; estimate $3–10 a month at 10,000 Bulgaria-heavy visits (payout threshold €70); in
  Bulgaria most likely a VAT registration under чл. 97а ЗДДС with monthly returns. Only text pages could carry ads.
- **A paid version needs no accounts and no server:** a merchant of record (Stripe Managed Payments, Paddle, Polar, Creem —
  ≈ €9 net of a €10 sale) + a signed licence key checked offline. Price €10 or more. Not copy protection in an MIT client.
- **Ideas that fit, best first:** venue/host branding on the stage; ready-made quiz packs (no Bulgarian seller found); a
  per-event pass; players answer from their phones (needs a server, ≈ $0–5 a month); a supporter licence.
- **Cloudflare piece by piece beats a bundle:** .com ≈ $10.46 a year, static hosting and mail forwarding free, Workers Paid
  $5 a month only when accounts/sync exist (≈ $0–5 a month up to 10,000 monthly users). GitHub Pages does not allow a
  primarily commercial site.
- **Google Play:** US$25 once (not 60); 12 testers for 14 consecutive days; `assetlinks.json` at the root of the domain (so
  after the move); a sale inside the Play app must use Play Billing (15 % in the EEA) or the Play app sells nothing; once the
  app earns, an individual's address and phone are public from 2027-03-01 (trader declaration by 2027-02-01).
- **Bulgaria:** the first euro decides the cost — 10 % as occasional "other income", or as a regular activity 15 % + self-employed
  contributions (≈ €172 a month minimum in 2026, unless the salary already reaches the cap); ЕООД ≈ €28 to register,
  accounting ≈ €600–1,200 a year (one provider's estimate). Statutes were not read directly — accountant first.
- **Exit:** small apps sell for ≈ 2–4× yearly profit (Flippa H1 2026 average 2.24×); no revenue, no price. Published MIT
  versions stay MIT; the name, logo, domain and unpublished Pro/content are what can be owned and sold.

Hard to change later — decide at the rename/move:
1. **Origin.** A new domain is a new origin: installed apps and saved quizzes do not follow. Move once, with the rename; fix
   apex vs `www` for good; release an export/import hand-over on the old address first; rehearse on a throw-away repo.
2. **Public repo.** Paid features and quiz packs never enter the public MIT repo (open core: MIT core, private Pro/content).
   Check the new name as a trade mark before buying the domain.
3. **Trader status and public address** (Play, legal notice, NRA) — one consistent answer before the first euro.
4. **"No cookies" and the strict CSP** survive everything except ads.
5. **Transferable accounts** (domain, repo, payments) and sole authorship, for a later sale.

Stages (each behind a gate; details and the 11 questions for the accountant in the report):
0 Decide (name, host, hand-over, open-core rule) → 1 Move (domain, rename, data hand-over) → 2 Grow (text pages, Microsoft
Store, optionally Play as a free app) → 3 First money (one-time Pro or content pack via a merchant of record; gate: accountant's
answers, onboarding confirmed, yearly net ≥ 2× yearly compliance cost) → 4 Server features (accounts, sync, phones) →
5 Ads on text pages only / sale of the product (with 12 months of revenue history).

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
