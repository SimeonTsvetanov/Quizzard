// @vitest-environment jsdom
// The heroes of a teams list (heroes/scenes/teams.ts) and the hero picker (heroes/picker.ts), heroes PLAN §3.3:
// a hero in place of each number badge, a button for the host that opens the picker, a choice that closes the
// dialog before it makes the move, sync() that swaps the figure inside the same slot, and the waves — one at a
// time, only on a live stage, a renamed team's once its name has settled for 600 ms.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HeroChoice, HeroDialog, HeroTeam, TeamsHeroesOptions } from "../../src/hero-types.ts";
import { HEROES_MARK } from "../../src/heroes/mark.ts";
import { createPicker } from "../../src/heroes/picker.ts";
import { RENAME_WAVE_MS, createTeamsHeroes } from "../../src/heroes/scenes/teams.ts";

const TEAMS: readonly HeroTeam[] = [
  { id: "t1", name: "Owls", hero: "wizard", colour: 0 },
  { id: "t2", name: "Foxes", hero: "alien", colour: 4 },
  // An older host's state: no hero, no colour (drawn by its place: the third hero, the third colour).
  { id: "t3", name: "Bears" },
];

/** A dialog opener that keeps what it was asked to show, and its close. */
function fakeDialog(): { open: HeroDialog; shown: () => HTMLElement | undefined; opener: () => HTMLElement | undefined; close: ReturnType<typeof vi.fn>; titles: string[] } {
  let content: HTMLElement | undefined;
  let opener: HTMLElement | undefined;
  const titles: string[] = [];
  const close = vi.fn(() => { content?.remove(); });
  const open: HeroDialog = (name, title, build) => {
    titles.push(`${name}: ${title}`);
    const built = build(close);
    content = built.content[0];
    opener = built.opener;
    if (content) document.body.append(content);
  };
  return { open, shown: () => content, opener: () => opener, close, titles };
}

function list(change: Partial<TeamsHeroesOptions> = {}): ReturnType<typeof createTeamsHeroes> & { slots: HTMLElement[] } {
  const heroes = createTeamsHeroes({ lang: "en", teams: TEAMS, mode: "end", canEdit: false, choose: () => undefined, ...change });
  const slots = (change.teams ?? TEAMS).map((_team, index) => heroes.slot(index));
  document.body.replaceChildren(...slots);
  return Object.assign(heroes, { slots });
}

const anim = (slot: HTMLElement | undefined): string | undefined => slot?.querySelector<SVGSVGElement>(".ch")?.dataset["anim"];
const options = (group: HTMLElement | undefined): HTMLButtonElement[] => [...(group?.querySelectorAll("button") ?? [])];

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("the audience's list", () => {
  it("puts each hero in place of the number badge, marked, hidden, its number on the corner", () => {
    const { slots } = list();
    expect(slots.map((slot) => slot.tagName)).toEqual(["SPAN", "SPAN", "SPAN"]);
    expect(slots.map((slot) => slot.getAttribute("data-qh-key"))).toEqual(["wizard:0", "alien:4", "banana-grump:2"]);
    for (const [index, slot] of slots.entries()) {
      expect(slot.getAttribute("data-qh")).toBe(HEROES_MARK);
      expect(slot.getAttribute("aria-hidden")).toBe("true");
      expect(slot.querySelector(".qh-number")?.textContent).toBe(String(index + 1));
      expect(slot.querySelector(".qh-figure")?.classList.contains("qh-still")).toBe(true);
    }
  });

  it("swaps a changed hero inside the same slot, and keeps an unchanged one as it is", () => {
    const heroes = list();
    const [first, second] = heroes.slots;
    const kept = second?.querySelector(".qh-figure");
    heroes.sync([{ ...TEAMS[0], id: "t1", name: "Owls", hero: "duck", colour: 0 }, ...TEAMS.slice(1)]);
    expect(heroes.slots[0]).toBe(first);
    expect(first?.getAttribute("data-qh-key")).toBe("duck:0");
    expect(first?.querySelectorAll(".qh-figure")).toHaveLength(1);
    expect(second?.querySelector(".qh-figure")).toBe(kept);
  });

  it("a slot for a team that is not in the list throws a RangeError", () => {
    const heroes = createTeamsHeroes({ lang: "en", teams: TEAMS, mode: "end", canEdit: false, choose: () => undefined });
    expect(() => heroes.slot(3)).toThrow(RangeError);
  });
});

describe("the host's list", () => {
  it("makes each hero a button named after its number, team and hero (the number it shows first: label in name), kept by its focus key", () => {
    const { slots } = list({ canEdit: true });
    expect(slots.map((slot) => slot.getAttribute("aria-label"))).toEqual(["1. Hero of Owls: Quizmage. Change", "2. Hero of Foxes: Resident. Change", "3. Hero of Bears: B2. Change"]);
    expect(slots.map((slot) => slot.getAttribute("aria-label")?.startsWith(slot.textContent))).toEqual([true, true, true]);
    expect(slots.map((slot) => slot.getAttribute("data-focus"))).toEqual(["hero-t1", "hero-t2", "hero-t3"]);
    expect(slots[0]?.getAttribute("aria-hidden")).toBeNull();
  });

  it("names them in Bulgarian with the team in quotes, and says how to change one", () => {
    const heroes = list({ canEdit: true, lang: "bg" });
    expect(heroes.slots[1]?.getAttribute("aria-label")).toBe("2. Героят на „Foxes“: Resident. Смени");
    expect(heroes.hint).toBe("Изберете героя, за да го смените.");
    expect(createTeamsHeroes({ lang: "en", teams: TEAMS, mode: "end", canEdit: true, choose: () => undefined }).hint).toBe("Select a hero to change it.");
  });

  it("says a team that bears its hero's name once (\"1. B1 (2). Change hero\"), and an empty name as \"Team 2\"", () => {
    const teams: readonly HeroTeam[] = [{ id: "t1", name: "B1 (2)", hero: "banana-nerd", colour: 0 }, { id: "t2", name: " ", hero: "alien", colour: 1 }];
    const dialog = fakeDialog();
    const heroes = list({ canEdit: true, teams, openDialog: dialog.open });
    expect(heroes.slots.map((slot) => slot.getAttribute("aria-label"))).toEqual(["1. B1 (2). Change hero", "2. Hero of Team 2: Resident. Change"]);
    expect(list({ canEdit: true, teams, lang: "bg" }).slots.map((slot) => slot.getAttribute("aria-label"))).toEqual(["1. „B1 (2)“. Смени героя", "2. Героят на „Отбор 2“: Resident. Смени"]);
    heroes.slots[1]?.click();
    expect(dialog.shown()?.getAttribute("aria-label")).toBe("Team 2");
  });

  it("hands its own button to the dialog as the opener: a pointer click has let the focus go, the focus still comes back to it", () => {
    const dialog = fakeDialog();
    const { slots } = list({ canEdit: true, openDialog: dialog.open });
    slots[2]?.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    expect(dialog.opener()).toBe(slots[2]);
  });

  it("opens the picker on a click: the team's name on the group, its hero pressed and focused", () => {
    const dialog = fakeDialog();
    const { slots } = list({ canEdit: true, openDialog: dialog.open });
    slots[1]?.click();
    expect(dialog.titles).toEqual(["hero: Choose a hero"]);
    const group = dialog.shown();
    expect(group?.getAttribute("role")).toBe("group");
    expect(group?.getAttribute("aria-label")).toBe("Foxes");
    expect(options(group).map((option) => option.textContent)).toEqual(["Quizmagetaken by Owls", "B1", "B2taken by Bears", "B3", "Residentchosen", "Farty", "Horny", "Stichy", "MonkY", "MishiMaus", "Drago", "Presteak", "Bóbr Curvy"]);
    expect(options(group).map((option) => option.getAttribute("aria-pressed"))).toEqual(["false", "false", "false", "false", "true", "false", "false", "false", "false", "false", "false", "false", "false"]);
    expect(document.activeElement).toBe(options(group)[4]);
  });

  it("closes the dialog first, then makes the move; the new name follows the sync", () => {
    const dialog = fakeDialog();
    const order: string[] = [];
    dialog.close.mockImplementation(() => { order.push("close"); });
    const choose = vi.fn((choice: HeroChoice) => { order.push(`${choice.type} ${choice.teamId} ${choice.hero}`); });
    const heroes = list({ canEdit: true, openDialog: dialog.open, choose });
    heroes.slots[0]?.click();
    options(dialog.shown())[5]?.click();
    expect(order).toEqual(["close", "setHero t1 duck"]);
    heroes.sync([{ ...TEAMS[0], id: "t1", name: "Owls", hero: "duck", colour: 0 }, ...TEAMS.slice(1)]);
    expect(heroes.slots[0]?.getAttribute("aria-label")).toBe("1. Hero of Owls: Farty. Change");
  });

  it("shows another team's hero taken — dimmed, its team named, still a focus stop — and a press on it does nothing (Moni 2026-12-18)", () => {
    const dialog = fakeDialog();
    const choose = vi.fn();
    list({ canEdit: true, openDialog: dialog.open, choose }).slots[1]?.click();
    const all = options(dialog.shown());
    expect(all.map((option) => option.hasAttribute("data-taken"))).toEqual([true, false, true, ...Array.from({ length: 10 }, () => false)]);
    expect(all[0]?.getAttribute("aria-disabled")).toBe("true");
    expect(all[4]?.hasAttribute("aria-disabled")).toBe(false); // its own hero is chosen, never taken
    all[0]?.click();
    expect(choose).not.toHaveBeenCalled();
    expect(dialog.close).not.toHaveBeenCalled();
    all[1]?.click();
    expect(choose).toHaveBeenCalledWith({ type: "setHero", teamId: "t2", hero: "banana-nerd" });
  });

  it("names a team that bears its hero's name by its number: \"taken by Team 2\", not \"taken by B1\"", () => {
    const dialog = fakeDialog();
    const teams: readonly HeroTeam[] = [{ id: "t1", name: "Owls", hero: "wizard", colour: 0 }, { id: "t2", name: "B1", hero: "banana-nerd", colour: 1 }];
    list({ canEdit: true, openDialog: dialog.open, teams }).slots[0]?.click();
    expect(options(dialog.shown())[1]?.textContent).toBe("B1taken by Team 2");
  });

  it("opens nothing where no dialog can open", () => {
    const { slots } = list({ canEdit: true });
    expect(() => slots[0]?.click()).not.toThrow();
  });
});

describe("the picker", () => {
  const picker = (onChoose = vi.fn()) => {
    const drawn = createPicker({ lang: "en", label: "Owls", current: "banana-nerd", colour: 3, onChoose });
    document.body.append(drawn.element);
    drawn.focus();
    return { drawn, buttons: options(drawn.element), onChoose };
  };
  const press = (key: string): void => { document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); };

  it("is one tab stop: the arrows, Home and End move the focus and the stop, around the ends", () => {
    const { buttons } = picker();
    const at = (): number => buttons.findIndex((button) => button === document.activeElement);
    expect(at()).toBe(1);
    press("ArrowRight");
    expect(at()).toBe(2);
    press("ArrowUp");
    press("ArrowLeft");
    expect(at()).toBe(0);
    press("ArrowLeft");
    expect(at()).toBe(12);
    press("ArrowDown");
    expect(at()).toBe(0);
    press("End");
    expect(at()).toBe(12);
    press("Home");
    expect(at()).toBe(0);
    expect(buttons.map((button) => button.tabIndex)).toEqual([0, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1]);
  });

  it("moves only the option with the focus or the pointer; the others stand still in the team's colour", () => {
    const { buttons } = picker();
    const still = (): boolean[] => buttons.map((button) => button.querySelector(".qh-figure")?.classList.contains("qh-still") ?? false);
    expect(still()).toEqual([true, false, true, true, true, true, true, true, true, true, true, true, true]);
    buttons[5]?.dispatchEvent(new Event("pointerenter"));
    expect(still()[5]).toBe(false);
    buttons[5]?.dispatchEvent(new Event("pointerleave"));
    expect(still()[5]).toBe(true);
    expect(buttons[0]?.querySelector<HTMLElement>(".qh-figure")?.style.getPropertyValue("--c-hat")).toBe("#F7D046");
  });

  it("chooses the clicked hero, the current one too", () => {
    const { buttons, onChoose } = picker();
    buttons[6]?.click();
    buttons[1]?.click();
    expect(onChoose.mock.calls).toEqual([["unicorn"], ["banana-nerd"]]);
  });
});

describe("the waves", () => {
  it("a team the stage did not show before waves on a live stage; the others stand still", async () => {
    const { slots } = list({ before: TEAMS.slice(0, 2) });
    await vi.advanceTimersByTimeAsync(0);
    expect(slots.map(anim)).toEqual([undefined, undefined, "wave"]);
  });

  it("nothing waves in a preview or the host panel, nor on a first draw", async () => {
    const preview = list({ before: [], mode: "still" });
    await vi.advanceTimersByTimeAsync(0);
    expect(preview.slots.map(anim)).toEqual([undefined, undefined, undefined]);
    const first = list();
    await vi.advanceTimersByTimeAsync(0);
    expect(first.slots.map(anim)).toEqual([undefined, undefined, undefined]);
  });

  it("one at a time: the second added team waves after the first is done", async () => {
    const { slots } = list({ before: TEAMS.slice(0, 1) });
    await vi.advanceTimersByTimeAsync(0);
    expect(slots.map(anim)).toEqual([undefined, "wave", undefined]);
    await vi.advanceTimersByTimeAsync(2000);
    expect(slots.map(anim)).toEqual([undefined, undefined, "wave"]);
  });

  it("a changed hero waves in its slot", async () => {
    const heroes = list();
    heroes.sync([TEAMS[0] ?? { id: "", name: "" }, { id: "t2", name: "Foxes", hero: "unicorn", colour: 4 }, TEAMS[2] ?? { id: "", name: "" }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(heroes.slots.map(anim)).toEqual([undefined, "wave", undefined]);
  });

  it("a renamed team waves once, when its name has stayed the same for 600 ms", async () => {
    const heroes = list();
    const renamed = (name: string): HeroTeam[] => [{ id: "t1", name, hero: "wizard", colour: 0 }, ...TEAMS.slice(1)];
    heroes.sync(renamed("O"));
    await vi.advanceTimersByTimeAsync(RENAME_WAVE_MS - 100);
    heroes.sync(renamed("Ow"));
    await vi.advanceTimersByTimeAsync(RENAME_WAVE_MS - 100);
    expect(anim(heroes.slots[0])).toBeUndefined();
    await vi.advanceTimersByTimeAsync(100);
    expect(anim(heroes.slots[0])).toBe("wave");
  });

  it("destroy stops a wave still to come", async () => {
    const heroes = list();
    heroes.sync([{ id: "t1", name: "Owls!", hero: "wizard", colour: 0 }, ...TEAMS.slice(1)]);
    heroes.destroy();
    await vi.advanceTimersByTimeAsync(RENAME_WAVE_MS * 2);
    expect(anim(heroes.slots[0])).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("destroy also ends a wave already running: no safety timer left on a figure no longer in the page", async () => {
    const heroes = list({ before: TEAMS.slice(0, 2) });
    await vi.advanceTimersByTimeAsync(0);
    expect(anim(heroes.slots[2])).toBe("wave");
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    heroes.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("a wave that fails is told and skipped; the waves after it still come", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    let calls = 0;
    // The first wave's play cannot read the motion setting; every later one can.
    vi.stubGlobal("matchMedia", () => {
      calls += 1;
      if (calls === 1) throw new Error("no media queries");
      return { matches: false };
    });
    const { slots } = list({ before: TEAMS.slice(0, 1) });
    await vi.advanceTimersByTimeAsync(0);
    expect(slots.map(anim)).toEqual([undefined, undefined, "wave"]);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("a hero swapped in the middle of its wave ends that wave: the new hero waves at once", async () => {
    const heroes = list({ before: TEAMS.slice(0, 2) });
    await vi.advanceTimersByTimeAsync(0);
    expect(anim(heroes.slots[2])).toBe("wave");
    heroes.sync([...TEAMS.slice(0, 2), { id: "t3", name: "Bears", hero: "duck", colour: 2 }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(heroes.slots[2]?.getAttribute("data-qh-key")).toBe("duck:2");
    expect(anim(heroes.slots[2])).toBe("wave");
    expect(vi.getTimerCount()).toBe(1);
  });
});
