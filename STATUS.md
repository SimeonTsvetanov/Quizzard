# STATUS — Quizmage

**Updated:** 2027-01-02 · **Phase:** 3 Build, live at https://quizmage.com/ · **Version:** see CHANGELOG (0.87.0: phones stay awake in an online game).
**Tests:** a change runs only its own + 11 `@key` before Deploy (DECISIONS 2026-12-27); everything = `pnpm verify:all` + full e2e, when Moni asks.

## What is live
- Shell in English, Bulgarian and German (one address each), installable, offline; tool pages, FAQ, llms.txt, wiki.
- Teams, Scores, Answer sheet, Quizzes — all their code is in `miniapps/` since 2026-11-23.
- Quizzes: five kinds of round, tiebreak, music, clips cut on import, credits, AI hand-off, 13 heroes, playing alone, the exported
  one-file quiz; on a computer the library and the one-screen workspace (0.85.0, docs/quiz-creator/WORKSPACE.md).
- Play online (Beta), public since 0.68.0: room server `rooms.quizmage.com`; earlier answers of the round (0.83.0); invitation link (0.84.0).
- The site's own visit count (0.86.0): `POST /visit` of the room server; numbers from 2026-12-31 on (services/rooms/README.md).
- Connect an assistant: a beta behind a hidden switch, relay `agents.quizmage.com` (docs/agents). FAQ, llms.txt, SEO texts and
  `service.json` do not name it until it is public.

## Next
- Waiting for Moni: his own quiz in the new workspace on a computer; an invitation sent to himself; the tablet and the pyramid in a real
  online game; a reader for the bg/de wording; clips made with his own Claude; iPhone checks.
- Agents: MD-13, the first real Wikimedia check, AG-11, then step 3 (the quizmaster; needs its own plan).

## Open, known
- Not proven: real phones and tablets, Safari and Firefox for the versions after the last full run; the full suite on 0.85.
- `quiz-heroes-shootout` "1280 × 720, 6 level teams": a hero 2 px outside its box in the middle of its animation, 2 of 4 runs.
- 0.85.0 review leftovers: a hidden question's text is the title of its own ⋯ list (`card-menu.ts`); focus after an export inside
  the window; a stale pane after an outside change while a field is held; listeners of the task round's music picker.
- `host-slot.ts` does not pass `endCue` on; the audience lobby shows the host's rename hint; limits of docs/online/EARLIER-ANSWERS.md §9.
- ESLint, Prettier and `tsc` still skip `miniapps/teams` and `miniapps/scores`.
- From the first plan (docs/PLAN.md): a quota warning and asking for lasting storage after a save (T-15); `pnpm new:miniapp` (T-17).
