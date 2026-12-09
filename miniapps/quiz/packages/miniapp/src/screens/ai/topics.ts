// Topic ideas under Topic in "Make a quiz with AI" (door.ts): broad, quiz-friendly topics written in each language
// (not translated word for word — the Bulgarian list has Bulgaria's own, the German one Germany's), of which a few are drawn at random each time
// the window opens. A tap fills Topic; nothing is sent. Loaded with the AI window, never with Home.
import type { Lang } from "../../contract.ts";

/**
 * About 16 topics per language the creator shows; each fills Topic as it is written. No word is longer than 10 letters:
 * a third of a 360 px phone's step holds it on one line, never broken inside a word („Олимпиади“, not „Олимпийски игри“).
 */
export const TOPIC_IDEAS: Readonly<Record<Lang, readonly string[]>> = {
  en: ["Movies", "Football", "90s music", "Geography", "Space", "Animals", "History", "Science", "Inventions", "Olympic Games", "Capital cities", "Food and drink", "TV series", "Famous paintings", "Mythology", "Books"],
  bg: ["България", "Българска история", "Българска музика", "Кино", "Футбол", "География", "Космос", "Животни", "Наука", "Открития", "Олимпиади", "Столици", "Храна и напитки", "Сериали", "Митология", "Книги"],
  de: ["Bundesliga", "Deutsche Geschichte", "Schlager", "Kino", "Fußball", "Geografie", "Weltraum", "Tiere", "Forschung", "Technik", "Olympia", "Städte der Welt", "Essen und Trinken", "Serien", "Mythologie", "Bücher"],
};

/** How many ideas a window shows: two rows of three on a phone, one row on a wide window. */
export const IDEAS_SHOWN = 6;

/**
 * Draws distinct ideas from a list in a random order (a partial Fisher–Yates shuffle of a copy).
 * @param ideas - the list to draw from; never changed
 * @param count - how many to draw; fewer when the list is shorter
 * @param random - a source of numbers in [0, 1), `Math.random` by default (tests pass their own)
 * @returns the drawn ideas, each at most once
 */
export function drawIdeas(ideas: readonly string[], count: number, random: () => number = Math.random): string[] {
  const pool = [...ideas];
  const wanted = Math.max(0, Math.min(Math.floor(count), pool.length));
  for (let index = 0; index < wanted; index += 1) {
    // A source outside [0, 1) (a test's own) still picks inside the part of the pool not drawn yet.
    const left = pool.length - index;
    const pick = index + Math.min(Math.max(Math.floor(random() * left), 0), left - 1);
    const chosen = pool[pick];
    const here = pool[index];
    if (chosen === undefined || here === undefined) break;
    pool[pick] = here;
    pool[index] = chosen;
  }
  return pool.slice(0, wanted);
}
