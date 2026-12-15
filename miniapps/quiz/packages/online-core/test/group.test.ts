// Grouping the teams' answers for marking (ARCHITECTURE §6 step 8; screens H5a–H5c): the same answer by the core's
// folding rule is one group, a different one another, no answer its own group last; most teams first, then first seen;
// a Golden pyramid's answers grouped one by one with the place each team wrote them in.
import { type Given, folded, judgeItems } from "@simeonts/quizzard-quiz-core/play";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type AnswerGroup, type TeamAnswer, groupAnswers } from "../src/index.ts";

const open = { type: "open" as const };
const pyramid = { type: "list" as const, asks: 4 };
const typed = (team: string, text: string): TeamAnswer => ({ team, given: { type: "open", text } });
const listed = (team: string, ...items: string[]): TeamAnswer => ({ team, given: { type: "list", items } });
const teamsOf = (group: AnswerGroup): readonly string[] => (group.kind === "item" ? group.members.map((member) => member.team) : group.teams);

describe("groupAnswers: one answer per team", () => {
  it("the same text in another case, form or spacing is one group; the first team's text is shown", () => {
    const groups = groupAnswers(open, [typed("t1", "  Sofia "), typed("t2", "SOFIA"), typed("t3", "so  fia"), typed("t4", "so fia"), typed("t5", "Café"), typed("t6", "café")]);
    expect(groups).toEqual([
      { kind: "given", given: { type: "open", text: "  Sofia " }, teams: ["t1", "t2"] },
      { kind: "given", given: { type: "open", text: "so  fia" }, teams: ["t3", "t4"] },
      { kind: "given", given: { type: "open", text: "Café" }, teams: ["t5", "t6"] },
    ]);
  });

  it("different answers are different groups: most teams first, then in the order first seen", () => {
    const groups = groupAnswers(open, [typed("t1", "Varna"), typed("t2", "Sofia"), typed("t3", "Ruse"), typed("t4", "sofia"), typed("t5", "Ruse")]);
    expect(groups.map(teamsOf)).toEqual([["t2", "t4"], ["t3", "t5"], ["t1"]]);
  });

  it("no answer, an empty text and an answer of another type are one group of their own, last", () => {
    const groups = groupAnswers(open, [{ team: "t1", given: null }, typed("t2", "   "), typed("t3", "Sofia"), { team: "t4", given: { type: "number", text: "1" } }]);
    expect(groups).toEqual([
      { kind: "given", given: { type: "open", text: "Sofia" }, teams: ["t3"] },
      { kind: "none", teams: ["t1", "t2", "t4"] },
    ]);
  });

  it("tapped answers: the same options in any order are one group; none picked is no answer", () => {
    const pick = (team: string, ...picked: string[]): TeamAnswer => ({ team, given: { type: "choice", picked } });
    const groups = groupAnswers({ type: "choice" }, [pick("t1", "a", "b"), pick("t2", "b", "a"), pick("t3", "a"), pick("t4")]);
    expect(groups.map(teamsOf)).toEqual([["t1", "t2"], ["t3"], ["t4"]]);
    expect(groups.at(-1)?.kind).toBe("none");
  });

  it("true/false, digits and typed numbers group by what was given", () => {
    const tf = (team: string, value: boolean): TeamAnswer => ({ team, given: { type: "trueFalse", value } });
    expect(groupAnswers({ type: "trueFalse" }, [tf("t1", true), tf("t2", false), tf("t3", true)]).map(teamsOf)).toEqual([["t1", "t3"], ["t2"]]);
    const digit = (team: string, value: number): TeamAnswer => ({ team, given: { type: "digit", digit: value } });
    expect(groupAnswers({ type: "digit" }, [digit("t1", 3), digit("t2", 3)]).map(teamsOf)).toEqual([["t1", "t2"]]);
    const number = (team: string, text: string): TeamAnswer => ({ team, given: { type: "number", text } });
    expect(groupAnswers({ type: "number" }, [number("t1", "8 849"), number("t2", " 8  849"), number("t3", "8849")]).map(teamsOf)).toEqual([["t1", "t2"], ["t3"]]);
  });

  it("no teams, no groups", () => {
    expect(groupAnswers(open, [])).toEqual([]);
  });
});

describe("groupAnswers: a Golden pyramid's answers one by one", () => {
  it("each different answer is a group with each team and the place it wrote it in", () => {
    const groups = groupAnswers(pyramid, [listed("t1", "Germany", "Austria", "", "Serbia"), listed("t2", "austria", "Bulgaria"), listed("t3", "Bulgaria", "Romania", "AUSTRIA ")]);
    expect(groups).toEqual([
      { kind: "item", text: "Austria", members: [{ team: "t1", slot: 1 }, { team: "t2", slot: 0 }, { team: "t3", slot: 2 }] },
      { kind: "item", text: "Bulgaria", members: [{ team: "t2", slot: 1 }, { team: "t3", slot: 0 }] },
      { kind: "item", text: "Germany", members: [{ team: "t1", slot: 0 }] },
      { kind: "item", text: "Serbia", members: [{ team: "t1", slot: 3 }] },
      { kind: "item", text: "Romania", members: [{ team: "t3", slot: 1 }] },
    ]);
  });

  it("an answer a team wrote twice counts once, at its first place, as the core judges it", () => {
    const team = listed("t1", "Danube", "danube ", "Rhine");
    expect(groupAnswers(pyramid, [team])).toEqual([
      { kind: "item", text: "Danube", members: [{ team: "t1", slot: 0 }] },
      { kind: "item", text: "Rhine", members: [{ team: "t1", slot: 2 }] },
    ]);
    const question = { id: "q", kind: "text", prompt: "?", answer: { type: "list", items: [] } };
    expect(judgeItems(question, team.given ?? undefined, 3)[1]).toEqual({ fixed: true, mark: "wrong" });
  });

  it("places beyond the answers asked for are not read; a team with nothing written gives no answer", () => {
    const groups = groupAnswers({ type: "list", asks: 2 }, [listed("t1", "a", "b", "c"), listed("t2", "", " "), { team: "t3", given: null }, { team: "t4", given: { type: "open", text: "a" } }]);
    expect(groups.map(teamsOf)).toEqual([["t1"], ["t1"], ["t2", "t3", "t4"]]);
    expect(groups.at(-1)?.kind).toBe("none");
  });
});

describe("groupAnswers properties", () => {
  const anyText = fc.oneof(fc.constantFrom("Sofia", "sofia", " SOFIA", "Varna", "", "  "), fc.string({ maxLength: 6 }));
  const anyTeams = fc.uniqueArray(fc.string({ minLength: 1, maxLength: 4 }), { maxLength: 12 }).chain((teams) =>
    fc.tuple(...teams.map((team) => fc.option(anyText, { nil: null }).map((text): TeamAnswer => ({ team, given: text === null ? null : { type: "open", text } })))),
  );

  it("every team is in exactly one group; a group holds exactly the teams of one folded text; sizes never grow", () => {
    fc.assert(
      fc.property(anyTeams, (answers) => {
        const groups = groupAnswers(open, answers);
        expect(groups.flatMap(teamsOf).sort()).toEqual(answers.map((answer) => answer.team).sort());
        const textOf = (given: Given | null): string => (given?.type === "open" ? folded(given.text) : "");
        for (const group of groups) {
          if (group.kind !== "given") continue;
          const key = textOf(group.given);
          expect(answers.filter((answer) => textOf(answer.given) === key).map((answer) => answer.team)).toEqual(group.teams);
        }
        const sizes = groups.filter((group) => group.kind !== "none").map((group) => teamsOf(group).length);
        expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
        expect(JSON.parse(JSON.stringify(groups))).toEqual(groups);
      }),
    );
  });
});
