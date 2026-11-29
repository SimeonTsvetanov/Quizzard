// The "Pictures" part of the AI prompts (draft/guide.ts): how an assistant names a picture — a Wikipedia
// article's title, a flag's country code, an article's flag, logo, coat of arms or map, an artwork, or an exact
// Commons file (draft/pictures.ts), all of which an assistant knows without opening a page — and, when the person ticked pictures, how many there MUST be: one standard round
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
    "The person wants pictures: they are part of the job. You do NOT need to open any web page for them. You name what a picture shows; Quizzard downloads it from free sources (Wikimedia Commons via Wikipedia and Wikidata, FlagCDN, the Art Institute of Chicago).",
    "- `picture` shows it with the question, `answerPicture` with the answer. A picture question still needs its text in `q`.",
    ...howMany(ask),
    "Name each picture in ONE of these ways:",
    "- A person, place, animal, object: the exact title of its English Wikipedia article — `\"picture\": \"Adele\"`, `\"Eiffel Tower\"`, `\"Red panda\"`.",
    "- A country's flag: its ISO 3166 code — `{ \"flag\": \"jp\" }` (`\"us-ca\"` for a US state, `\"eu\"`). Use it for every country flag.",
    "- A city's or region's flag, a logo, a coat of arms, a location map: `{ \"of\": \"Barcelona\", \"show\": \"flag\" }`, `show` one of `flag`, `logo`, `coat of arms`, `map`. Logos only where free (simple or public ones, e.g. NASA).",
    "- A painting: its Wikipedia article (`\"The Starry Night\"`), or a public-domain work of the Art Institute of Chicago — `{ \"artwork\": \"A Sunday on La Grande Jatte\", \"artist\": \"Georges Seurat\" }`.",
    "- Only if you opened its page: an exact Wikimedia Commons file, `\"File:Name.jpg\"`. NEVER invent or guess a file name.",
    "Rules:",
    "- Real titles only, as the article writes them. Quizzard checks every picture and sends back the ones it cannot find — then give another.",
    "- Album covers, film posters and most brand logos are NOT free: for a song or a film, picture the singer, an actor or a place.",
    "- No private people and no pictures of children.",
    "- Pictures only in standard and Safe rounds.",
    "- At most one picture with the question and one with the answer.",
    "- Before you answer, count the pictures against the REQUIRED lines.",
    "- Do not write authors or licences.",
  ];
}
