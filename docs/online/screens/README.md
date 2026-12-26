# Play online — screens on paper (ON-B1)

Pictures of the screens "Play online" („Играй онлайн“) adds, for Moni to correct before any code is written
(PLAN ON-B1, SPEC §3). They are HTML mock-ups built from the real things: `design/tokens.css`, the generated accent and
fonts, the quiz player's own CSS (`miniapp.quiz` layer: stage, bar, dialogs, heroes, pyramid field and window) and
the heroes' real SVG art. What is new is drawn in `src/host-*.css` and `src/join-*.css` (layer `miniapp.online`).
Nothing here is shipped, linked or imported by the app.

## Regenerate

```bash
pnpm generate                                  # fonts.css and accent.css (git-ignored) — once
node docs/online/screens/shoot.mjs [out-dir]   # every picture, light and dark → default <scratchpad>/online-screens/
node docs/online/screens/shoot.mjs --only=H2b,P4f    # some of them
node docs/online/screens/shoot.mjs --serve     # serve src/ on a free 127.0.0.1 port to look in a browser
```

Pictures are named `<id>-<device>-<theme>.png` (`desktop` 1280×800, `phone` 390×844, `phone360` 360×740,
`phone320` 320×568), at device scale 2. The script fails on a console error, a failed request or a horizontal
overflow. Pages are `src/<id>.html`; `build.mjs` fills `<!--include:part key="value"-->` (from `src/parts/`),
`<!--hero:id:colour-->`, `<!--head:id:colour-->`, `<!--icon:LucideName-->` and `<!--qr-->` at serve time.
**The QR code is real** (task ON-B2): `packages/core/src/qr` encodes `https://quizmage.com/join#482913`, read from
`packages/core/dist` — run `pnpm build` (or `pnpm -F @simeonts/quizzard-core build`) once first.

## Screens

| id | Device | What it shows | SPEC |
|---|---|---|---|
| H1 | desktop, phone | Teams screen with „Играй онлайн“ beside „Играй сам“ | O1 |
| H1b | desktop, phone | The same offline: the button is there, dimmed, a note says why | O1, O8 |
| H1c | desktop | **P8c lives here:** „Онлайн играта е пълна за днес — играйте с точки на ръка“ on the host's teams screen, where a room would be opened (no phone ever sees it) | O9 |
| H2a | desktop, phone | Lobby, nobody yet: PIN 482 913, QR, `quizmage.com/join`, „Чакаме отборите“ | O1 |
| H2b | desktop, phone | Lobby with 5 teams (hero, name, rename / remove, the 40-character name) and „Започни“ | O1, O2 |
| H2c | desktop, phone | Leaving the lobby asks first: „Да се затвори ли стаята?“ | O1, O7 |
| H3 | desktop | A question on the stage: heroes light up when their team answered, never what they wrote; the room's clock | O3, O5 |
| H3b | desktop | „Всички отговориха“ — the bar's main button becomes „Затвори въпроса“ | O3, O5 |
| H4a | desktop | Two screens: the host panel with the marking view | O6 |
| H4b | desktop | The big screen meanwhile: „Водещият проверява отговорите“ with the heroes | O6 |
| H5a | desktop, phone | One screen: marking a written answer — right answer on top, each different answer once with its teams, ✓ / ✗, perfect match proposed, „Остават 3“, Undo | O6 |
| H5b | desktop, phone | The same for a Golden pyramid question (many rows, two columns) | O6 |
| H5c | desktop, phone | All marked: each team's points before „Напред“ | O6 |
| H6 | desktop | „Връзката със стаята прекъсна“ — „Изчакай“ or „Продължи с точки на ръка“ | O8 |
| P1 | 360, 320 | Enter the PIN (or scan) | O2 |
| P1b | 360 | Wrong PIN: „Няма стая с този ПИН…“ | O2, O9 |
| P2 | 360 | Team name (16/40) and hero; four heroes taken („Зает“) | O2 |
| P3 | 360 | In the lobby, waiting for the host | O2 |
| P4a–P4e | 360 (P4c also 320) | Choice, true/false (picture stays on the big screen), open text, number (sending), Safe digit — each with the room's clock and „Записано“ only for a confirmed answer | O3, O5 |
| P4c-kb | 360 | Open text with the keyboard up: question, field and „Записано“ in the top 55 % | O3, O10 |
| P4f | 360, 320 | Golden pyramid: the player's field under each question (1–4 answers), the save state pinned to the bottom | O3 |
| P4f-kb | 360 | The pyramid's window with the keyboard up („Готово“ in its head) | O3, O10 |
| P5 / P5b | 360 | Time is up, the answer is final / a late change was refused, the saved answer counts | O3, O5 |
| P6a / P6b / P6c | 360 | Revealed: right (+1) / wrong (0) / a written answer waiting for the host's mark | O4, O6 |
| P7 | 360 | Connection lost, reconnecting by itself; the last screen dimmed under the banner | O8 |
| P8a / P8b | 360 | Removed by the host / the game is over and the room deleted | O2, O7 |
| P9a–P9d | 360 | Earlier questions of the open round (EARLIER-ANSWERS.md): the strip on the question on show, an earlier one with „Към въпрос 4“, the host has moved on („Сега е въпрос 5“), the round over with the team's answers | O3 |

## Questions for Moni

1. **Tone on the phone:** formal plural („Напишете“, „Можете да го смените“) as the rest of Quizmage, or the brief's
   „можеш да го смениш“? *Recommend formal plural* — a team is several people and the app already speaks so.
2. **Written answers: sent by „Запиши“ or saved as they type?** The pictures use a button (one clear moment the room
   confirms). *Recommend the button* for open/number, auto-save for the pyramid's fields (they live in a window).
3. **Close a question early:** when every team has answered, the bar's main button becomes „Затвори въпроса“ (H3b).
   Should the question also close by itself then? *Recommend no* — the host may still be reading it out.
4. **Start:** „Започни“ in the bar (H2b) rather than a second button in the lobby. *Recommend the bar* — same place as
   every other "next" in the player.
5. **The default teams** („Отбор 1…“) disappear when a room opens and the lobby fills with the teams that join.
   *Recommend yes*; offline play keeps them.
6. **Removed team (P8a):** may it join again with the PIN? *Recommend yes, as a new team* (a mistake is cheap to undo).
7. **Phone after the reveal:** only this question's points (P6a), or the team's total and place too? *Recommend only
   the question* — the standings belong to the big screen.
8. **Pyramid window on the phone:** „Готово“ moved to the window's head and rows closer (P4f-kb) so it fits above the
   keyboard; on the stage it stays as SOLO-SPEC §8. *Recommend this for /join only.*
9. **Keyboard shortcuts in marking** (↑ ↓, Enter ✓, Delete ✗, Z undo — the line under H5a): keep them visible on
   the stage? *Recommend in the panel only (H4a)*; the room does not need them.
10. **One-screen marking (H5a) is seen by the room**, including teams' wrong answers with their heroes. *Recommend
    keeping it* — it is the fun of a pub quiz; with two screens (H4a/H4b) the room sees only „Водещият проверява“.

## What the pictures showed

- **A 40-character team name does not fit one line** at 320–390 px: the phone's bar gives it two lines; the lobby,
  marking rows and points cut it with "…" (the whole name in its title). The SPEC should say so.
- **The keyboard takes ~45 % of a 360×740 phone.** A long question (3–4 lines) plus field plus save state only just
  fits (P4c-kb); the pyramid's window with 3–4 fields does not fit as SOLO-SPEC §8 draws it (Done under the fields) —
  hence question 8. At 320×568 the pyramid page scrolls, so its save state is pinned to the bottom bar.
- **"Saved" needs a third state:** between tapping and the room's confirmation the phone shows „Изпраща се…“ (P4d);
  a change that arrives late is refused while the earlier saved answer still counts (P5b). Worth one line in O3/O5.
- **P8c is the host's message, not the phone's:** O9 stops new rooms, so it belongs on the teams screen (H1c).
- **The QR must stay dark on white in the dark theme** (it sits on a white plate in H2a/H2b) or phones will not read it.
- **A Golden pyramid question with 12 teams × 4 answers** gives many different answers: the marking rows need two
  columns on desktop (H5b) and a scrolling list on a phone.
- **The phone needs no app shell**: /join is its own small page (logo, team, one task), on the stage's ground so it
  reads as part of the same game.
