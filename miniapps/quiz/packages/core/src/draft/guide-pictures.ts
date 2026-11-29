// The "Pictures" part of the AI prompts (draft/guide.ts): how an assistant names a picture — the title of the
// Wikipedia article whose main picture shows the subject, which every assistant knows without opening a page,
// or an exact Commons file — and, when the person ticked pictures, how many there MUST be: one standard round
// all of pictures, and about a quarter of the other questions with one (Moni 2026-11-29: an assistant left to
// itself added none, and one that could not browse took "then leave them out").

/** What the pictures are asked for: a whole quiz or new rounds (with their standard rounds and size), or new questions. */
export interface PictureAsk {
  readonly target: "quiz" | "rounds" | "questions" | "guide";
  /** Standard rounds asked for, and questions in each (for new questions: how many). */
  readonly rounds: number;
  readonly perRound: number;
}

/**
 * How many questions at least must have a picture: a whole picture round and a quarter of the rest with two or
 * more standard rounds, a third of one round, a quarter of new questions.
 * @param ask - what is asked for
 */
export function picturesNeeded({ target, rounds, perRound }: PictureAsk): number {
  if (target === "guide" || perRound <= 0) return 0;
  if (target === "questions") return Math.max(1, Math.ceil(perRound / 4));
  if (rounds >= 2) return perRound + Math.max(1, Math.ceil(((rounds - 1) * perRound) / 4));
  return rounds === 1 ? Math.max(1, Math.ceil(perRound / 3)) : 0;
}

/** The lines that say how many pictures must be in the answer. */
function howMany(ask: PictureAsk): readonly string[] {
  const { target, rounds, perRound } = ask;
  if (target === "guide") {
    return ["- How many: when the person wants pictures and the quiz has two or more standard rounds, make ONE of them a picture round (every question has a `picture`), and give about one in four of the other questions a picture, with the question or with the answer."];
  }
  if (target === "questions") {
    return [`- REQUIRED: at least ${String(picturesNeeded(ask))} of the ${String(perRound)} new questions have a picture — with the question (\`picture\`) or with the answer (\`answerPicture\`).`];
  }
  if (rounds >= 2) {
    return [
      `- REQUIRED: ONE of the ${String(rounds)} standard rounds is a picture round: EVERY one of its ${String(perRound)} questions has a \`picture\` and asks about it ("Who is this singer?", "Which city is this?", "Whose flag is this?"); give the round a name that says so.`,
      `- REQUIRED: in the other standard rounds, at least ${String(picturesNeeded(ask) - perRound)} questions (about one in four) have a picture too — with the question (\`picture\`) or with the answer (\`answerPicture\`, to show what the answer looks like). Spread them over the rounds.`,
    ];
  }
  if (rounds === 1) return [`- REQUIRED: at least ${String(picturesNeeded(ask))} of the ${String(perRound)} questions of the standard round have a picture — with the question (\`picture\`) or with the answer (\`answerPicture\`).`];
  return ["- Give pictures to some questions of the Safe round, if there is one."];
}

/**
 * The "Pictures" section of a prompt.
 * @param ask - what is asked for, so the section can say how many pictures there must be
 */
export function pictureSection(ask: PictureAsk): readonly string[] {
  return [
    "## Pictures",
    "The person wants pictures: they are part of the job, not an extra. You do NOT need to open any web page for them.",
    "- Name a picture by the exact title of the English Wikipedia article whose main picture shows it: `\"picture\": \"Adele\"`, `\"picture\": \"Eiffel Tower\"`, `\"picture\": \"Flag of Japan\"`, `\"picture\": \"Red panda\"`. Quizzard downloads that article's main picture from Wikimedia Commons by itself, only when its licence is free.",
    "- `picture` shows it with the question (\"Who is this?\"); `answerPicture` shows it with the answer (the answer's subject, to see what it looks like). A picture question still needs its text in `q`.",
    ...howMany(ask),
    "- Choose subjects whose article has a clear, free main picture: people in their public role, cities, buildings, landmarks, flags (\"Flag of …\"), maps, animals, plants, objects, paintings. Album covers, film posters, game covers and logos are NOT free: for a song, a film or a game, picture the singer, an actor, the director or a place instead.",
    "- Use real titles only, as the article writes them (\"Leonardo DiCaprio\", not \"Leo DiCaprio\"). Quizzard checks every title before it takes the quiz and sends back the ones that do not exist or have no free picture — then give another title.",
    "- If you can open web pages, you may give an exact Wikimedia Commons file instead (`\"File:Name.jpg\"`, copied from its page). NEVER invent or guess a file name.",
    "- No private people and no pictures of children.",
    "- Pictures go only on questions of standard and Safe rounds (a Golden pyramid shows its questions as text; Make the quizmaster laugh and a free game have none).",
    "- At most one picture with the question and one with the answer.",
    "- Before you answer, count the pictures against the REQUIRED lines above.",
    "- Quizzard keeps each picture's author and licence by itself: do not write them.",
  ];
}
