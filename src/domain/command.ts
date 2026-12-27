/**
 * What the command palette can do with plain words: "gym 45" logs 45 minutes on Gym,
 * "start gym" starts a timer on it, "14 mar" goes to that day. Pure: the palette runs them.
 */
import { parseLeadingDay } from "./time/parseDay";
import type { Goal, LocalDate } from "./types";

export type TypedCommand =
  | { kind: "log"; goal: Pick<Goal, "id" | "name" | "color">; minutes: number }
  | { kind: "start"; goal: Pick<Goal, "id" | "name" | "color"> }
  | { kind: "date"; day: LocalDate };

/** Longest stretch one typed log can add. */
const MAX_MINUTES = 12 * 60;

/** "45", "45m", "45 min", "1h", "1.5h", "1h30", "1h 30m" → minutes; anything else → null. */
export function parseMinutes(text: string): number | null {
  const s = text.trim().toLowerCase();
  const hm = /^(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hours?)(?:\s*(\d{1,2})\s*(?:m|min|mins|minutes?)?)?$/.exec(s);
  const m = hm ? null : /^(\d{1,3})\s*(?:m|min|mins|minutes?)?$/.exec(s);
  const minutes = hm ? Math.round(Number(hm[1]) * 60) + Number(hm[2] ?? 0) : m ? Number(m[1]) : null;
  return minutes !== null && minutes > 0 && minutes <= MAX_MINUTES ? minutes : null;
}

/** Goals whose name, or a word in it, starts with `query`; an exact name first. */
export function matchGoals<G extends Pick<Goal, "name">>(goals: readonly G[], query: string): G[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const exact = goals.filter((g) => g.name.toLowerCase() === q);
  const rest = goals.filter((g) => !exact.includes(g) && (g.name.toLowerCase().startsWith(q) || g.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q))));
  return [...exact, ...rest];
}

/** Every reading of `input`, likeliest first. Empty when it is just a search. */
export function readCommand(input: string, goals: readonly Pick<Goal, "id" | "name" | "color">[], today: LocalDate): TypedCommand[] {
  const s = input.trim().replace(/\s+/g, " ");
  if (!s) return [];
  const out: TypedCommand[] = [];

  const start = /^(?:start|timer|track)\s+(.+)$/i.exec(s);
  if (start) for (const goal of matchGoals(goals, start[1]!)) out.push({ kind: "start", goal });

  // The duration is whatever follows the last word that isn't part of it: "gym 1h 30m".
  const log = /^(.+?)\s+(\d[\d.]*\s*(?:[a-z]+)?(?:\s*\d{1,2}\s*[a-z]*)?)$/i.exec(s);
  const minutes = log ? parseMinutes(log[2]!) : null;
  if (log && minutes !== null) for (const goal of matchGoals(goals, log[1]!)) out.push({ kind: "log", goal, minutes });

  const lead = parseLeadingDay(s, today);
  if (lead && lead.rest === "") out.push({ kind: "date", day: lead.day });
  return out;
}
