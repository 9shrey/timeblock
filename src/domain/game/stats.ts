/**
 * Character stats. Every goal feeds one stat (Gym → Strength, Read → Wisdom, …), so the
 * Quests view can show a character sheet instead of a table of hours. A goal's stat is
 * chosen in its dialog; until then it is guessed from the goal's name.
 */
import type { Goal, StatId } from "../types";

export type { StatId } from "../types";

export interface StatInfo {
  id: StatId;
  name: string;
  /** What kind of goal feeds it, shown in the goal dialog. */
  hint: string;
}

export const STATS: readonly StatInfo[] = [
  { id: "str", name: "Strength", hint: "Gym, lifting, sports" },
  { id: "sta", name: "Stamina", hint: "Cardio, running, walking" },
  { id: "int", name: "Intellect", hint: "Study, coding, practice" },
  { id: "wis", name: "Wisdom", hint: "Reading, journaling, reflection" },
  { id: "cha", name: "Charisma", hint: "Friends, family, social" },
  { id: "craft", name: "Craft", hint: "Work, projects, making things" },
];

export const STAT_IDS: readonly StatId[] = STATS.map((s) => s.id);

export function isStatId(v: unknown): v is StatId {
  return typeof v === "string" && (STAT_IDS as readonly string[]).includes(v);
}

export function statInfo(id: StatId): StatInfo {
  return STATS.find((s) => s.id === id)!;
}

/** Word stems per stat, checked in this order (so "run" beats nothing, "book club" reads as Wisdom). */
const KEYWORDS: readonly (readonly [StatId, readonly string[]])[] = [
  ["str", ["gym", "exercise", "lift", "weight", "strength", "workout", "calisthenic", "climb", "boxing", "sport", "football", "tennis", "badminton", "cricket", "basketball", "yoga"]],
  ["sta", ["cardio", "run", "jog", "walk", "swim", "bike", "cycl", "hike", "step", "row"]],
  ["wis", ["read", "book", "journal", "meditat", "reflect", "pray", "write", "writing", "diary"]],
  ["int", ["study", "gate", "dsa", "leetcode", "code", "coding", "program", "learn", "course", "exam", "math", "thesis", "research", "practice", "language", "lecture", "homework"]],
  ["cha", ["social", "friend", "family", "date", "call", "party", "mom", "mum", "dad", "people", "network"]],
  ["craft", ["work", "job", "client", "project", "build", "side", "office", "ship", "design", "music", "guitar", "piano", "art", "draw"]],
];

/** Best guess from the goal's name; Craft when nothing matches. */
export function guessStat(name: string): StatId {
  const words = name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  for (const [stat, stems] of KEYWORDS) {
    if (words.some((w) => stems.some((s) => w.startsWith(s)))) return stat;
  }
  return "craft";
}

/** The goal's chosen stat, or the guess from its name. */
export function statOf(goal: Pick<Goal, "name" | "stat">): StatId {
  return goal.stat ?? guessStat(goal.name);
}
