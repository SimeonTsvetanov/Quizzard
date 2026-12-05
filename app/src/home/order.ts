// Card order of the Home launcher (SPEC F1): the hero tool first (the Quiz creator, DECISIONS 2026-12-05), then the
// mini-app used last, then the other ready ones in registry order, then every "coming" card. Pure, so home.ts only
// renders it.
import type { MiniAppEntry } from "@simeonts/quizzard-core";

/** What decides the Home order besides the registry. */
export interface HomeOrderOptions {
  /** Id of the mini-app opened last (saved pref), `null` when none; unknown or "coming" changes nothing. */
  readonly lastUsedId: string | null;
  /** Id of the tool that always leads as the large tile, `null` for none; unknown or "coming" changes nothing. */
  readonly heroId: string | null;
}

/**
 * Returns the registry in Home order; the input is not changed.
 * @param entries - the registry lines in registry order
 * @param options - the last used tool and the hero tool
 * @returns the same entries: the ready hero, then the other ready ones (last used first, then registry order), then
 *   the coming ones — the last used tool never takes the hero's place
 */
export function orderForHome(entries: readonly MiniAppEntry[], { lastUsedId, heroId }: HomeOrderOptions): MiniAppEntry[] {
  const ready = entries.filter((entry) => entry.meta.status === "ready");
  const coming = entries.filter((entry) => entry.meta.status === "coming");
  const hero = ready.find((entry) => entry.meta.id === heroId);
  const others = ready.filter((entry) => entry !== hero);
  const lastUsed = others.find((entry) => entry.meta.id === lastUsedId);
  const secondary = lastUsed === undefined ? others : [lastUsed, ...others.filter((entry) => entry !== lastUsed)];
  return [...(hero === undefined ? [] : [hero]), ...secondary, ...coming];
}
