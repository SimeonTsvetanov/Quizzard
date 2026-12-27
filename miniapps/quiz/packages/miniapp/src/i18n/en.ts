import { enAi } from "./en-ai.ts";
import { enDesk } from "./en-desk.ts";
import { enFirst } from "./en-first.ts";

/**
 * English texts of the quiz creator — the source of truth for every key (bg.ts must match). The creator itself starts
 * with `enFirst` alone and adds the AI windows' and the workspace's texts when they open (translate.ts `addEnglish`), so it never imports
 * this whole dictionary: tests and the types do.
 */
export const en = { ...enFirst, ...enDesk, ai: { ...enFirst.ai, ...enAi.ai } } as const;

/** A dictionary's shape: the same keys, any texts. */
type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

/** The shape every language's dictionary must have. */
export type Messages = Shape<typeof en>;
