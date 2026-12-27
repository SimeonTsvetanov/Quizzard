// The lobby before Start (online ARCHITECTURE §3 "Teams", §6 step 2; SPEC O2, B7): the phones that join, are away or
// leave, and the host's rename and remove of a team there. The room is told by sync.ts, which reads the lobby's names
// and `removed`. Pure; used by online.ts.
import { MAX_SEATS, NAME_MAX } from "@simeonts/quizzard-quiz-online-core";
import type { Online, OnlineAction } from "./model.ts";

type Of<T extends OnlineAction["type"]> = Extract<OnlineAction, { type: T }>;

/**
 * Returns the lobby with a phone's news: in (or renamed) or away (its phone sleeps: it still has its seat, also when it
 * joined while this end was away), gone (out); never more than the room's seats, and nothing more of a seat the host
 * removed.
 * @param online - the online part, in the lobby
 * @param action - the room's news of one seat
 */
export function lobbySeat(online: Online, { seat, name, hero, state }: Of<"seat">): Online {
  const others = online.lobby.filter((entry) => entry.seat !== seat);
  if (state === "gone") return { ...online, lobby: others };
  if (online.removed?.includes(seat) === true) return online;
  const at = online.lobby.findIndex((entry) => entry.seat === seat);
  if (at === -1 && online.lobby.length >= MAX_SEATS) return online;
  const lobby = at === -1 ? [...online.lobby, { seat, name, hero }] : online.lobby.map((entry, index) => (index === at ? { seat, name, hero } : entry));
  return { ...online, lobby };
}

/**
 * Returns the lobby with a team renamed by the host: the name cut to the room's limit; a blank one, an unchanged one or
 * a seat not in the lobby changes nothing (the same object).
 * @param online - the online part, in the lobby
 * @param action - the seat and its new name
 */
export function lobbyName(online: Online, { seat, name }: Of<"lobbyName">): Online {
  const named = name.slice(0, NAME_MAX);
  const entry = online.lobby.find((candidate) => candidate.seat === seat);
  if (entry === undefined || named.trim() === "" || named === entry.name) return online;
  return { ...online, lobby: online.lobby.map((candidate) => (candidate === entry ? { ...entry, name: named } : candidate)) };
}

/**
 * Returns the lobby without a team the host removed; its seat is kept in `removed`, so the room is told and a late
 * frame of that seat does not bring it back. A seat not in the lobby changes nothing.
 * @param online - the online part, in the lobby
 * @param action - the seat
 */
export function lobbyRemove(online: Online, { seat }: Of<"lobbyRemove">): Online {
  if (!online.lobby.some((entry) => entry.seat === seat)) return online;
  return { ...online, lobby: online.lobby.filter((entry) => entry.seat !== seat), removed: [...(online.removed ?? []), seat] };
}
