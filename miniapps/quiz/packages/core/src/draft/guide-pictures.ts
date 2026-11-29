// The "Pictures" part of the AI prompts (draft/guide.ts): where a picture comes from, how it is named and
// that a name is never made up — and, when the person ticked pictures, how many there MUST be: one standard
// round all of pictures, and about a quarter of the other questions with one (Moni 2026-11-29: an assistant
// left to itself added almost none).

/** What the pictures are asked for: a whole quiz or new rounds (with their standard rounds and size), or new questions. */
export interface PictureAsk {
  readonly target: "quiz" | "rounds" | "questions" | "guide";
  /** Standard rounds asked for, and questions in each (for new questions: how many). */
  readonly rounds: number;
  readonly perRound: number;
}

/** The lines that say how many pictures must be in the answer. */
function howMany({ target, rounds, perRound }: PictureAsk): readonly string[] {
  if (target === "guide") {
    return ["- How many: when the person wants pictures and the quiz has two or more standard rounds, make ONE of them a picture round (every question has a `picture`), and give about one in four of the other questions a picture, with the question or with the answer."];
  }
  if (target === "questions") {
    const least = Math.max(1, Math.ceil(perRound / 4));
    return [`- REQUIRED: at least ${String(least)} of the ${String(perRound)} new questions have a picture — with the question (\`picture\`) or with the answer (\`answerPicture\`).`];
  }
  if (rounds >= 2) {
    const others = Math.max(1, Math.ceil(((rounds - 1) * perRound) / 4));
    return [
      `- REQUIRED: ONE of the ${String(rounds)} standard rounds is a picture round: EVERY one of its ${String(perRound)} questions has a \`picture\` and asks about it ("Which city is this?", "Whose flag is this?"); give the round a name that says so.`,
      `- REQUIRED: in the other standard rounds, at least ${String(others)} questions (about one in four) have a picture too — with the question (\`picture\`) or with the answer (\`answerPicture\`, to show what the answer looks like). Spread them over the rounds.`,
    ];
  }
  if (rounds === 1) {
    return [`- REQUIRED: at least ${String(Math.max(1, Math.ceil(perRound / 3)))} of the ${String(perRound)} questions of the standard round have a picture — with the question (\`picture\`) or with the answer (\`answerPicture\`).`];
  }
  return ["- Give pictures to some questions of the Safe round, if there is one."];
}

/**
 * The "Pictures" section of a prompt.
 * @param ask - what is asked for, so the section can say how many pictures there must be
 */
export function pictureSection(ask: PictureAsk): readonly string[] {
  return [
    "## Pictures",
    "The person wants pictures: they are part of the job, not an extra. A picture is a file of Wikimedia Commons — no other website.",
    "- `\"picture\": \"File:Name.jpg\"` shows it with the question (\"Which city is this?\"); `\"answerPicture\": \"File:Name.jpg\"` shows it with the answer. A picture question still needs its text in `q`.",
    ...howMany(ask),
    "- Use ONLY a file you have opened in this conversation: search commons.wikimedia.org, open the file's own page (https://commons.wikimedia.org/wiki/File:Name.jpg), make sure the page exists and shows the picture, and copy its exact name. NEVER invent, guess, complete, translate or remember a file name. Quizzard downloads every file before it takes the quiz and refuses names that do not exist.",
    "- No good file for a question? Choose another question whose subject has one — do not drop the picture.",
    "- If you cannot open web pages at all, write the questions without pictures and say so in the one line after the code block.",
    "- Choose pictures that make the question clear: landmarks, flags, maps, animals, plants, objects, artworks, well-known public figures in their public role. No private people and no pictures of children.",
    "- Pictures go only on questions of standard and Safe rounds (a Golden pyramid shows its questions as text; Make the quizmaster laugh and a free game have none).",
    "- At most one picture with the question and one with the answer.",
    "- Before you answer, count the pictures against the REQUIRED lines above.",
    "- Quizzard keeps each picture's author and licence by itself: do not write them.",
  ];
}
