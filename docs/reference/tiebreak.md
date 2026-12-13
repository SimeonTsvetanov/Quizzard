# Tiebreak questions

This page lists when tiebreak questions are played, how a question is decided, who wins, and the rules of the **Number** answer. To add the questions to a quiz, see [Make a quiz](../how-to/make-a-quiz.md#add-tiebreak-questions). To run a shootout, see [Play a quiz](../how-to/play-a-quiz.md#play-a-tiebreak).

Tiebreak questions settle a shared first place. They are played one at a time, only by the teams that are level, and the team that is closest wins. In Български the stage and the quiz call them **Дузпи**.

## When the tiebreak is played

| Situation | What happens |
|---|---|
| Two or more teams are level on first place after the last round, and the quiz has playable tiebreak questions | The stage opens **Tiebreak!** and plays the questions. |
| One team is first | The game goes to the **Final result**. No tiebreak question is shown. |
| The game has one team (see [Play a quiz alone](../how-to/play-a-quiz-alone.md)) | There is no shared place, so the game goes to the **Final result**. No tiebreak question is shown. |
| Second place, third place or a lower place is shared | The game goes to the **Final result**. Only a shared first place starts a tiebreak. |
| The quiz has no tiebreak questions, or none of them is finished | **A tie for first place** opens, where you name the winner or add points. |
| You select **Skip to the tie screen** | **A tie for first place** opens, with **Undo** for a few seconds. Once a team has won, the button is gone. |
| The questions are used up and the teams are still level | **A tie for first place** opens, for the teams still in. |

If you correct a score so that first place is no longer shared, the tiebreak screens are passed over. If you correct one so that teams are level again, they come back.

## What the stage shows

The following table lists the screens of a tiebreak in order. They come after the last **Leaderboard**.

| Screen | What it shows |
|---|---|
| **Tiebreak!** | How many teams are level and on how many points, the rules, and a row of dots for each team. With three teams or more it also says that a team that misses while others score is out. If you wrote your own rules text for the tiebreak, the stage shows that instead. With the heroes on, the level teams' heroes march to a line. |
| **Tiebreak · Question 1** | The question as on any slide, with its picture, audio, video or music, and the timer. It shows no points. The number is the question's place among the questions that are played. |
| The answer screen | The question, a row for each team that was level, with its number or mark, and the answer with its explanation once you show it. A team that is already out stays in its row, dimmed. |
| **A tie for first place** | Only after a shootout that ended level or was skipped. |
| **Final result** | The winner of the shootout is first, and a line under the title names it, for example "Owls win the tiebreak!". A team named **Winner** on the tie screen: "Named the winner after a tie: Owls". |

The room sees each team's number as you enter it. Who scored, who is out and the dots for the question appear only when you show the answer, so the result does not give itself away. The answer screen has no picture, audio or video of the question. The menu's **Go to** list has no tile for these screens.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/play-a-quiz/shootout-dark.png">
  <img src="../images/play-a-quiz/shootout-light.png" alt="The answer screen of the first tiebreak question with three teams: each team's number, how far it was, and the team that missed marked out." width="640">
</picture>

## How a question is decided

A question counts only when every team still in has a mark: a number or **No answer** for a **Number** question, a tick or a cross for any other answer. Until then nobody wins or leaves. The following table lists the outcomes of a counted question.

| Teams still in | Teams that scored | Result |
|---|---|---|
| Any | Exactly one | That team wins the tiebreak and the quiz. |
| Any | None, or all of them | Nobody is out. The next question follows. |
| Three or more | Two or more, but not all | The teams that missed are out. The others play the next question. |

- A team that is out stays out for the rest of the shootout. Its row is dimmed and reads **Out**.
- The first team to win a question alone wins the quiz.
- If every question is played and more than one team is still in, **A tie for first place** opens.

### Closest number

For a **Number** question, a team scores when its number is the closest to the right one. The distance is measured on numbers kept to three decimals. Teams at the same distance all score, and the row of each shows how far off it was, for example "14 off". **No answer** never scores.

### Right or wrong

A tiebreak question can have any kind of answer. For **Open answer**, **Multiple choice** and **True / false**, you mark each team with a tick (right) or a cross (wrong). The button you pressed is filled; press it again to take the mark back. A team that is right scores.

## Who is first, second and third

- The winner of the shootout is first. The other teams follow in the order they left: a team that stayed in longer is ahead of one that left earlier. Teams that left on the same question share a place.
- Points do not change. The podium shows level totals, and the shootout decides the order.
- A team removed from the game takes its marks with it. **Start the game again** clears every mark.
- The game is saved with its marks. After a reload the shootout continues on the same screen.

## Number answer

**Number** is a kind of answer for a question whose answer is one number, such as a year, a count or a height. It is offered under **How it is answered** in every standard round and in the tiebreak questions, and it is the kind of answer an added tiebreak question starts with.

| Field | What it holds | Limits |
|---|---|---|
| **The right number** | The number the answer is. | Up to 1,000,000,000,000 either way, with up to 3 decimals. A fourth decimal is rounded when you leave the field. |
| **Unit (optional)** | A word shown after the number, such as "m". | Up to 20 characters. |
| **Read as …** | How Quizmage understood what you typed. | — |

A question with a **Number** answer is not finished until it has its number. In a standard round the number is shown with the answer and gives no points by itself; you enter the points as for any other answer.

### How a number is read

The field and the host's entry read what you type in the language of the app or of the game.

| | English | Български | Deutsch |
|---|---|---|---|
| Decimal mark | `.` as in `8848.86` | `,` or `.` as in `8848,86` | `,` as in `8848,86` |
| Digit groups | A comma or a space, always three digits: `8,849`, `1 000` | A space, always three digits: `1 969` | A dot or a space, always three digits: `8.849`, `1 000` |
| A comma between other digits | Not a number: `1,5` | The decimal mark | The decimal mark |
| A dot between other digits | The decimal mark | The decimal mark | Not a number: `1.5` |
| Negative | A leading `-` | A leading `-` | A leading `-` |
| Anything else | Not a number | Not a number | Not a number |

Other kinds of space between digit groups, such as a no-break space, count as a space. A text that is not a number reads **Type a number, like 1969 or 8848.86** in the creator and **Not a number** on the stage.

The answer is shown in the way of the language. In every language a number of four digits has no group mark, so a year reads `1989`, and from five digits English groups with a comma (`12,345`), Български with a space (`12 345`) and Deutsch with a dot (`12.345`).

## Limits

| Limit | Value |
|---|---|
| Tiebreaks in a quiz | 1, always after the last round |
| Questions in a tiebreak | 1 to 50; 3 when you add them by hand; 5 when an AI assistant writes a whole quiz |
| Tiebreak questions an AI assistant writes for a quiz that exists | With **Add a round with AI**: 3 more every time, after the quiz's own (fewer when only fewer fit, none when it has 50). With **Write tiebreak questions with AI**: 1 to 5, at first the number the quiz lacks (3 when it has 5) |
| Time for a tiebreak question | 5 to 600 seconds; 30 to start with |
| Points | None; the tiebreak adds no points and is not counted as a round |
| Characters in a number typed by the host | 32 |

The full list of limits is in [Limits](limits.md).

## Related

- [Make a quiz](../how-to/make-a-quiz.md)
- [Play a quiz](../how-to/play-a-quiz.md)
- [Play a quiz alone](../how-to/play-a-quiz-alone.md)
- [Heroes](heroes.md#the-tiebreak): what the heroes do in the shootout
- [Limits](limits.md)
- [Quizmage user documentation](../index.md)
