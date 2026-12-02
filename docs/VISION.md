# Vision — Quizzard beyond the free toolkit

> **Idea — not planned, not promised.** Recorded 2026-11-30 from Moni's words so it is not lost. Nothing here is in
> the SPEC, the PLAN or any release; each part would need its own spec, its own decisions and a fresh look at
> privacy, payments and the law before any work starts. The free toolkit stays free.

## The idea

Quizzard grows from a free web toolkit into an **official, distributed app** for quiz nights — in the app stores as
well as on the web — that hosts and teams come back to, because it remembers them and looks like them.

## Parts of it

1. **An official distributed app.** Quizzard as an installable app in the stores, not only a PWA on GitHub Pages,
   with the same offline-first core.
2. **Paid packs for hosts and for teams.** Hosts buy question packs, round kinds, stage themes or hero sets; teams buy
   things for their own profile (a mascot, its colours, its animations). The free toolkit keeps everything it has.
3. **Team profiles with their own mascot.** A team has a profile with a mascot made for it by an AI from a short
   description. The base is already in the repo: the mascot format an AI can follow
   ([quiz-creator/MASCOT-FORMAT.md](quiz-creator/MASCOT-FORMAT.md)), its validator (`pnpm mascot:check`) and the
   unlisted `/mascots` playground that shows any mascot in every animation and scene.
4. **Saved results and stats.** A team's results are kept over many quiz nights: games played, wins, how many first
   places, its best rounds.
5. **Teams join on their phones.** At a quiz night each team joins the quiz master's game on a phone; when the quiz
   master finalises the game, the results go into every team's overall stats.
6. **Personalisation nobody else offers.** A team's own mascot, its colours and its history on the big screen make the
   night theirs — the reason people come back and buy more packs.

## What it would need (not decided)

Accounts or another way to keep a team's profile across devices; a server for joining a game and keeping stats (today
nothing leaves the device); payments and store listings; an AI service, or the "copy to your own AI" way of
**Make a quiz with AI**, for the mascots; and new Terms and Privacy. Each of these changes what Quizzard promises
today, so each is a decision for Moni first.
