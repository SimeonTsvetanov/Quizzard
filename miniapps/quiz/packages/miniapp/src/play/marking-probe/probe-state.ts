// The marking probe's game (e2e build only; online PLAN ON-07a): a case's marks, changed by the view's intents as the
// online game will change them — a row marks each of its teams (a list's answer in each team's own place), Undo takes
// the last mark back (one level, as `Online.undo`) — and the points once nothing waits: a right answer's worth each.
import { type AnswerGroup, type LastMark, type MarkingInput, type MarkingModel, markingModel } from "@simeonts/quizzard-quiz-online/host";
import type { ProbeCase } from "./fixtures.ts";

/** The marks of a case as they stand. */
interface Marks {
  readonly marks: Readonly<Record<string, boolean>>;
  readonly itemMarks: Readonly<Record<string, readonly (boolean | null)[]>>;
  readonly last?: LastMark | undefined;
}

/** A case's game: its model now, a mark, Undo. */
export interface ProbeGame {
  model(): MarkingModel;
  mark(group: AnswerGroup, right: boolean): void;
  undo(): void;
}

/** The marks with a row's teams marked (`right`), or their marks taken off (`null`). */
function marked(now: Marks, group: AnswerGroup, right: boolean | null): Marks {
  switch (group.kind) {
    case "given": {
      const marks = Object.fromEntries(Object.entries(now.marks).filter(([team]) => !group.teams.includes(team)));
      return { ...now, marks: right === null ? marks : { ...marks, ...Object.fromEntries(group.teams.map((team) => [team, right])) } };
    }
    case "item": {
      const itemMarks: Record<string, readonly (boolean | null)[]> = { ...now.itemMarks };
      for (const { team, slot } of group.members) {
        const own = [...(itemMarks[team] ?? [])];
        while (own.length <= slot) own.push(null);
        own[slot] = right;
        itemMarks[team] = own;
      }
      return { ...now, itemMarks };
    }
    case "none":
      return now;
  }
}

/** The row of a group in a model (the view hands back the group of the model it drew, not this one). */
const rowOf = (model: MarkingModel, group: AnswerGroup): MarkingModel["rows"][number] | undefined => model.rows.find((row) => JSON.stringify(row.group) === JSON.stringify(group));

/** The model of the marks, with each team's points once nothing waits (a right answer's worth, a list's 1 each). */
function modelOf(probe: ProbeCase, now: Marks): MarkingModel {
  const input: MarkingInput = { ...probe.input, ...now };
  const first = markingModel(input);
  // As the game (online `gameMarking`): rows no mark of the host's touched stay, so a ticked match can still be changed.
  if (first.left > 0 || first.rows.every((row) => row.isFixed || row.isMatch)) return first;
  const points = Object.fromEntries(input.teams.map((team) => [team.id, first.rows.filter((row) => row.state === "right" && row.teams.includes(team)).length * probe.worth]));
  return markingModel({ ...input, points });
}

/**
 * Starts a case's game.
 * @param probe - the case
 */
export function probeGame(probe: ProbeCase): ProbeGame {
  let now: Marks = { marks: probe.marks, itemMarks: probe.itemMarks, last: probe.last };
  // The case starts with a last mark: Undo takes it off the row whose answer it names.
  const first = probe.last === undefined ? undefined : modelOf(probe, now).rows.find((row) => row.text === probe.last?.text);
  let before: Marks | null = first === undefined ? null : { ...marked(now, first.group, null), last: undefined };
  return {
    model: () => modelOf(probe, now),
    mark: (group, right) => {
      const row = rowOf(modelOf(probe, now), group);
      if (row === undefined) return;
      before = { ...now, last: undefined };
      now = { ...marked(now, row.group, right), last: { text: row.text, right } };
    },
    undo: () => {
      // One level, as the online game keeps it (`Online.undo`).
      if (before === null) return;
      now = before;
      before = null;
    },
  };
}
