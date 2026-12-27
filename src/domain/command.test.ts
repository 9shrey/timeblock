import { describe, expect, it } from "vitest";
import { matchGoals, parseMinutes, readCommand } from "./command";

const goals = [
  { id: "g1", name: "Gym", color: "#f00" },
  { id: "g2", name: "Thesis writing", color: "#0f0" },
  { id: "g3", name: "Guitar", color: "#00f" },
];
const today = "2026-12-26";

describe("parseMinutes", () => {
  it("reads minutes and hours", () => {
    expect(parseMinutes("45")).toBe(45);
    expect(parseMinutes("45m")).toBe(45);
    expect(parseMinutes("45 min")).toBe(45);
    expect(parseMinutes("1h")).toBe(60);
    expect(parseMinutes("1.5h")).toBe(90);
    expect(parseMinutes("1h30")).toBe(90);
    expect(parseMinutes("1h 30m")).toBe(90);
    expect(parseMinutes("2 hours")).toBe(120);
  });

  it("refuses nothing, too much and words", () => {
    expect(parseMinutes("0")).toBeNull();
    expect(parseMinutes("13h")).toBeNull();
    expect(parseMinutes("mar")).toBeNull();
    expect(parseMinutes("14 mar")).toBeNull();
  });
});

describe("matchGoals", () => {
  it("matches the start of the name or of a word, exact first", () => {
    expect(matchGoals(goals, "g").map((g) => g.id)).toEqual(["g1", "g3"]);
    expect(matchGoals(goals, "writ").map((g) => g.id)).toEqual(["g2"]);
    expect(matchGoals([...goals, { id: "g4", name: "Gymnastics", color: "" }], "gym").map((g) => g.id)).toEqual(["g1", "g4"]);
    expect(matchGoals(goals, " ")).toEqual([]);
  });
});

describe("readCommand", () => {
  it("logs time on a goal", () => {
    expect(readCommand("gym 45", goals, today)).toEqual([{ kind: "log", goal: goals[0], minutes: 45 }]);
    expect(readCommand("thesis 1h 30m", goals, today)).toEqual([{ kind: "log", goal: goals[1], minutes: 90 }]);
  });

  it("starts a timer", () => {
    expect(readCommand("start gym", goals, today)).toEqual([{ kind: "start", goal: goals[0] }]);
    expect(readCommand("Start   g", goals, today).map((c) => c.kind === "start" && c.goal.id)).toEqual(["g1", "g3"]);
  });

  it("goes to a day", () => {
    expect(readCommand("14 mar", goals, today)).toEqual([{ kind: "date", day: "2026-03-14" }]);
    expect(readCommand("2025-01-02", goals, today)).toEqual([{ kind: "date", day: "2025-01-02" }]);
    expect(readCommand("yesterday", goals, today)).toEqual([{ kind: "date", day: "2026-12-25" }]);
  });

  it("is a plain search otherwise", () => {
    expect(readCommand("export", goals, today)).toEqual([]);
    expect(readCommand("", goals, today)).toEqual([]);
    expect(readCommand("chess 45", goals, today)).toEqual([]);
    expect(readCommand("14 mar party", goals, today)).toEqual([]);
  });
});
