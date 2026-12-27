/**
 * Highlights: one line a day, the thing worth remembering about it. A day without one has no
 * row, so clearing the text deletes the row.
 */
import { del, put } from "./changes";
import type { IcsEvent } from "./ics/parse";
import { addDays, addMonths, diffDays, formatDateLong, formatDayLabel, formatDayMonth, formatDuration, parseLocalDate } from "./time/localDate";
import { monthFromName, parseLeadingDay } from "./time/parseDay";
import type { Block, ChangeSet, Env, Goal, Highlight, LocalDate, Now } from "./types";

/** In characters, as the database counts them. */
export const HIGHLIGHT_MAX = 200;

/** Text as it is stored: one line, trimmed, at most `HIGHLIGHT_MAX` characters. */
export function cleanHighlight(text: string): string {
  const line = text.replace(/[\s\p{Cc}]+/gu, " ").trim();
  return [...line].slice(0, HIGHLIGHT_MAX).join("").trimEnd();
}

/** Writes a day's highlight, or clears it when the text is empty. Empty when nothing changes. */
export function highlightChanges(
  existing: Highlight | undefined,
  day: LocalDate,
  input: { text: string; goalId: string | null },
  env: Env,
): ChangeSet {
  const text = cleanHighlight(input.text);
  if (!text) return existing ? [del("highlights", day)] : [];
  if (existing && existing.text === text && existing.goalId === input.goalId) return [];
  const now = env.nowMs();
  return [put("highlights", { day, text, goalId: input.goalId, createdAt: existing?.createdAt ?? now, updatedAt: now })];
}

// --- throwback -----------------------------------------------------------------------------

export interface Memory {
  highlight: Highlight;
  /** "A year ago today", or the date for a day that isn't an anniversary. */
  when: string;
}

const MONTHS_BACK: readonly [months: number, when: string][] = [
  [6, "Six months ago today"],
  [3, "Three months ago today"],
  [1, "A month ago today"],
];

/** Days a highlight has to be old before it can come back on an ordinary day. */
const OLD_ENOUGH_DAYS = 14;
/** Fewer than this and the same few would come round every other day. */
const ENOUGH_TO_ROTATE = 5;

/**
 * The highlight to bring back on `today`: an anniversary if there is one (years first, then
 * six, three and one month), otherwise an older one, a different one each day until all of
 * them have been shown. Null when there is nothing old enough yet.
 */
export function memoryFor(highlights: Readonly<Record<LocalDate, Highlight>>, today: LocalDate): Memory | null {
  const old = Object.keys(highlights)
    .filter((d) => d <= addDays(today, -OLD_ENOUGH_DAYS))
    .sort();
  const first = old[0];
  if (first === undefined) return null;

  const years = parseLocalDate(today).y - parseLocalDate(first).y;
  for (let n = 1; n <= years; n++) {
    const h = highlights[addMonths(today, -12 * n)];
    if (h) return { highlight: h, when: n === 1 ? "A year ago today" : `${n} years ago today` };
  }
  for (const [months, when] of MONTHS_BACK) {
    const h = highlights[addMonths(today, -months)];
    if (h) return { highlight: h, when };
  }

  if (old.length < ENOUGH_TO_ROTATE) return null;
  // A stride with no common factor visits every one once before repeating, out of order.
  const h = highlights[old[(diffDays("2000-01-01", today) * stride(old.length)) % old.length]!]!;
  return { highlight: h, when: sameYear(h.day, today) ? formatDayMonth(h.day) : formatDateLong(h.day) };
}

const sameYear = (a: LocalDate, b: LocalDate) => a.slice(0, 4) === b.slice(0, 4);

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** About 0.618 of `n`, nudged up until it shares no factor with `n`. */
function stride(n: number): number {
  let s = Math.max(1, Math.round(n * 0.618));
  while (gcd(s, n) !== 1) s++;
  return s;
}

// --- suggestions ---------------------------------------------------------------------------

export interface Suggestion {
  text: string;
  goalId: string | null;
  /** How long it took ("2h 30m"), "All day", or empty for the day's goal time. */
  detail: string;
}

export interface SuggestInput {
  day: LocalDate;
  now: Now;
  goals: Readonly<Record<string, Goal>>;
  /** The day's blocks and connected calendars' events, with as many from the days around it as are at hand: they tell the routine from the rare. */
  blocks: readonly Block[];
  events: readonly Pick<IcsEvent, "day" | "title" | "startMinute" | "endMinute" | "allDay">[];
}

const MAX_SUGGESTIONS = 4;
/** A goal needs this much time in a day before the time itself is worth a line. */
const NOTABLE_MINUTES = 120;

/**
 * What a day offers as its highlight, likeliest first: all-day events, then whatever else was
 * on it with the rarest titles first (a dinner beats the lunch that is there every day), then
 * the goal most of the day went to. Nothing that hasn't started yet.
 */
export function suggestHighlights({ day, now, goals, blocks, events }: SuggestInput): Suggestion[] {
  const items = [
    ...events.map((e) => ({ day: e.day, start: e.startMinute, end: e.endMinute, title: e.title, goalId: null as string | null, allDay: e.allDay })),
    ...blocks.filter((b) => !b.skipped).map((b) => ({ day: b.day, start: b.startMinute, end: b.endMinute, title: b.title, goalId: b.goalId, allDay: false })),
  ].map((i) => ({ ...i, title: cleanHighlight(i.title) }));

  const daysWith = new Map<string, Set<LocalDate>>();
  for (const i of items) {
    const key = i.title.toLowerCase();
    const days = daysWith.get(key);
    if (days) days.add(i.day);
    else daysWith.set(key, new Set([i.day]));
  }

  const started = (i: { day: LocalDate; start: number }) => i.day === day && (day < now.day || (day === now.day && i.start < now.minute));
  const byTitle = new Map<string, (typeof items)[number]>();
  for (const i of items) {
    if (!i.title || !started(i)) continue;
    const key = i.title.toLowerCase();
    const same = byTitle.get(key);
    // A plan block and the actual block that came of it are one thing; keep the goal.
    if (!same) byTitle.set(key, i);
    else if (!same.goalId && i.goalId) byTitle.set(key, { ...same, goalId: i.goalId });
  }

  const often = (title: string) => daysWith.get(title.toLowerCase())!.size;
  const out: Suggestion[] = [...byTitle.values()]
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || often(a.title) - often(b.title) || b.end - b.start - (a.end - a.start) || a.start - b.start)
    .map(({ title, goalId, allDay, start, end }) => ({ text: title, goalId, detail: allDay ? "All day" : formatDuration(end - start) }));

  const perGoal = new Map<string, number>();
  for (const b of blocks) {
    if (b.layer === "actual" && b.goalId && started({ day: b.day, start: b.startMinute })) {
      perGoal.set(b.goalId, (perGoal.get(b.goalId) ?? 0) + b.endMinute - b.startMinute);
    }
  }
  const [goalId, minutes] = [...perGoal].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
  const time = goals[goalId] && minutes >= NOTABLE_MINUTES ? [{ text: `${formatDuration(minutes)} of ${goals[goalId].name}`, goalId, detail: "" }] : [];

  return [...out.slice(0, MAX_SUGGESTIONS - time.length), ...time];
}

// --- the year's entry line -----------------------------------------------------------------

export type Entry =
  | { kind: "empty" }
  /** Just a month's name: jump to it. */
  | { kind: "month"; month: number }
  /** Text that doesn't start with a date. */
  | { kind: "no-date" }
  | { kind: "future"; day: LocalDate }
  /** A date with nothing after it yet. */
  | { kind: "no-text"; day: LocalDate }
  /** Ready to save; `replaces` is the line the day has now, if it would change. */
  | { kind: "ready"; day: LocalDate; text: string; replaces: string | null };

/**
 * Reads a line like "14 mar moved into the new flat". A date without a year is in `year`
 * (the one on screen). Days after `today` are refused: a highlight is something that happened.
 */
export function readEntry(input: string, today: LocalDate, year: number, highlights: Readonly<Record<LocalDate, Highlight>>): Entry {
  if (!input.trim()) return { kind: "empty" };
  const month = monthFromName(input);
  if (month !== null) return { kind: "month", month };
  const lead = parseLeadingDay(input, today, year);
  if (!lead) return { kind: "no-date" };
  if (lead.day > today) return { kind: "future", day: lead.day };
  const text = cleanHighlight(lead.rest);
  if (!text) return { kind: "no-text", day: lead.day };
  const existing = highlights[lead.day]?.text;
  return { kind: "ready", day: lead.day, text, replaces: existing && existing !== text ? existing : null };
}

/** How many of `year`'s days have a highlight. */
export function countInYear(highlights: Readonly<Record<LocalDate, Highlight>>, year: number): number {
  const prefix = `${year}-`;
  return Object.keys(highlights).filter((d) => d.startsWith(prefix)).length;
}

/** Highlights whose text has every word of `query`, newest first. Empty for an empty query. */
export function searchHighlights(highlights: Readonly<Record<LocalDate, Highlight>>, query: string, limit = 6): Highlight[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return Object.values(highlights)
    .filter((h) => {
      const text = h.text.toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => (a.day < b.day ? 1 : -1))
    .slice(0, limit);
}

/** A year's highlights as plain text: the year, then one "Sat 14 Mar  Moved into the new flat" line a day. */
export function highlightsAsText(highlights: Readonly<Record<LocalDate, Highlight>>, year: number): string {
  const days = Object.values(highlights)
    .filter((h) => h.day.startsWith(`${year}-`))
    .sort((a, b) => (a.day < b.day ? -1 : 1));
  return [`${year}`, "", ...days.map((h) => `${formatDayLabel(h.day)}  ${h.text}`), ""].join("\n");
}
